import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions, getSecondaryAuth } from '../firebase/config';
import {
  AccountStatus,
  AdminStats,
  AppUser,
  DEFAULT_ADMIN_PERMISSIONS,
  UserInvite,
  UserPermissions,
  UserRole,
} from '../types';
import { logActivity } from './activityLogService';
import { handleFirestoreError, OperationType } from './firestoreError';

export function emailToInviteId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export async function fetchAdminStats(): Promise<AdminStats> {
  const path = 'systemMeta/adminStats';
  try {
    const snap = await getDoc(doc(db, 'systemMeta', 'adminStats'));
    if (!snap.exists()) {
      return { activeAdminCount: 0, bootstrapCompleted: false };
    }
    return snap.data() as AdminStats;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function bootstrapFirstAdmin(params: {
  firebaseUser: FirebaseUser;
  fullName: string;
  verificationCode?: string;
}): Promise<AppUser> {
  const { firebaseUser, fullName, verificationCode } = params;
  const cleanEmail = (firebaseUser.email || '').trim().toLowerCase();
  const cleanName = (fullName || firebaseUser.displayName || 'System Administrator').trim().slice(0, 120);

  // 1. Try deployed Cloud Function first when Secret Manager is configured
  if (verificationCode) {
    try {
      const fn = httpsCallable<
        { fullName: string; verificationCode: string },
        { success: boolean }
      >(functions, 'bootstrapFirstAdmin');
      await fn({ fullName: cleanName, verificationCode: verificationCode.trim() });
      const created = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (created.exists()) {
        return created.data() as AppUser;
      }
    } catch (fnError: unknown) {
      const msg = fnError instanceof Error ? fnError.message : String(fnError);
      // If Cloud Function explicitly rejected the code or bootstrap state, throw immediately
      if (
        msg.includes('invalid-argument') ||
        msg.includes('permission-denied') ||
        msg.includes('already-exists') ||
        msg.includes('Invalid') ||
        msg.includes('disabled')
      ) {
        throw fnError;
      }
      // Otherwise Cloud Functions are not deployed yet (e.g. Starter Tier) -> verify via Express server
      const resp = await fetch('/api/auth/verify-bootstrap-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: verificationCode.trim() }),
      });
      const check = (await resp.json()) as { configured: boolean; valid: boolean };
      if (check.configured && !check.valid) {
        throw new Error('Invalid administrator bootstrap verification code.');
      }
      if (!check.configured && cleanEmail !== 'erichpaulmahinay@gmail.com') {
        throw new Error(
          'Bootstrap verification secret is not configured on this server. Sign in with the authorized owner Google account or configure ADMIN_BOOTSTRAP_CODE.'
        );
      }
    }
  }

  // 2. Atomic Firestore transaction for initial owner bootstrap
  const statsRef = doc(db, 'systemMeta', 'adminStats');
  const adminRef = doc(db, 'admins', firebaseUser.uid);
  const userRef = doc(db, 'users', firebaseUser.uid);
  const settingsRef = doc(db, 'systemSettings', 'general');
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const statsSnap = await tx.get(statsRef);
      if (statsSnap.exists() && statsSnap.data()?.bootstrapCompleted) {
        throw new Error(
          'Initial administrator setup is already completed. Public administrator registration is permanently disabled.'
        );
      }
      const settingsSnap = await tx.get(settingsRef);

      tx.set(statsRef, {
        activeAdminCount: 1,
        bootstrapCompleted: true,
        updatedAt: serverTimestamp(),
      });

      tx.set(adminRef, {
        uid: firebaseUser.uid,
        email: cleanEmail,
        status: AccountStatus.ACTIVE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(userRef, {
        uid: firebaseUser.uid,
        fullName: cleanName,
        email: cleanEmail,
        role: UserRole.ADMINISTRATOR,
        permissions: DEFAULT_ADMIN_PERMISSIONS,
        supplierId: '',
        status: AccountStatus.ACTIVE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });

      if (!settingsSnap.exists()) {
        tx.set(settingsRef, {
          storeName: 'StockLedger Store',
          contactEmail: cleanEmail,
          contactPhone: '',
          storeAddress: '',
          currency: 'USD',
          currencySymbol: '$',
          defaultLowStockThreshold: 10,
          receiptHeader: 'Thank you for shopping with us!',
          receiptFooter: 'Please keep this receipt for your records.',
          taxRate: 0,
          updatedAt: serverTimestamp(),
          updatedBy: firebaseUser.uid,
        });
      }

      tx.set(logRef, {
        userId: firebaseUser.uid,
        userName: cleanName,
        userRole: UserRole.ADMINISTRATOR,
        action: 'ADMIN_BOOTSTRAPPED',
        description: `Initial administrator account (${cleanEmail}) bootstrapped and public admin registration permanently locked.`,
        targetId: firebaseUser.uid,
        timestamp: serverTimestamp(),
      });
    });

    const userSnap = await getDoc(userRef);
    return userSnap.data() as AppUser;
  } catch (error) {
    if (error instanceof Error && error.message.includes('already completed')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'systemMeta/adminStats');
  }
}

export async function resolveAuthenticatedUser(
  firebaseUser: FirebaseUser
): Promise<{ profile: AppUser | null; needsBootstrap: boolean; uninvited: boolean }> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const profile = userSnap.data() as AppUser;
      if (profile.status === AccountStatus.ACTIVE && firebaseUser.emailVerified) {
        await updateDoc(userRef, {
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return { profile, needsBootstrap: false, uninvited: false };
    }

    // Check if an Admin pre-authorized this email via userInvites
    const email = (firebaseUser.email || '').trim().toLowerCase();
    if (email && firebaseUser.emailVerified) {
      const inviteId = emailToInviteId(email);
      const inviteRef = doc(db, 'userInvites', inviteId);
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists()) {
        const invite = inviteSnap.data() as Omit<UserInvite, 'id'>;
        if (
          !invite.claimed &&
          (invite.role === UserRole.WORKER ||
            invite.role === UserRole.SUPPLIER ||
            invite.role === UserRole.ADMINISTRATOR) &&
          invite.status === AccountStatus.ACTIVE
        ) {
          if (invite.role === UserRole.ADMINISTRATOR) {
            const statsRef = doc(db, 'systemMeta', 'adminStats');
            const adminRef = doc(db, 'admins', firebaseUser.uid);
            await runTransaction(db, async (tx) => {
              const statsSnap = await tx.get(statsRef);
              const currentAdminCount = Number(statsSnap.data()?.activeAdminCount || 0);
              if (currentAdminCount >= 5) {
                throw new Error(
                  'Maximum limit of 5 active administrator accounts reached. Contact an existing administrator.'
                );
              }
              tx.update(statsRef, {
                activeAdminCount: currentAdminCount + 1,
                bootstrapCompleted: true,
                updatedAt: serverTimestamp(),
              });
              tx.set(adminRef, {
                uid: firebaseUser.uid,
                email,
                status: AccountStatus.ACTIVE,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              tx.set(userRef, {
                uid: firebaseUser.uid,
                fullName: invite.fullName,
                email,
                role: UserRole.ADMINISTRATOR,
                permissions: DEFAULT_ADMIN_PERMISSIONS,
                supplierId: '',
                status: AccountStatus.ACTIVE,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                lastLoginAt: serverTimestamp(),
              });
              tx.update(inviteRef, {
                claimed: true,
                claimedBy: firebaseUser.uid,
                updatedAt: serverTimestamp(),
              });
            });
          } else {
            const batch = writeBatch(db);
            batch.set(userRef, {
              uid: firebaseUser.uid,
              fullName: invite.fullName,
              email,
              role: invite.role,
              permissions: invite.permissions,
              supplierId: invite.supplierId || '',
              status: invite.status,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              lastLoginAt: serverTimestamp(),
            });
            batch.update(inviteRef, {
              claimed: true,
              claimedBy: firebaseUser.uid,
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
          }
          const claimedSnap = await getDoc(userRef);
          return {
            profile: claimedSnap.data() as AppUser,
            needsBootstrap: false,
            uninvited: false,
          };
        }
      }
    }

    const stats = await fetchAdminStats();
    if (!stats.bootstrapCompleted) {
      return { profile: null, needsBootstrap: true, uninvited: false };
    }

    return { profile: null, needsBootstrap: false, uninvited: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
  }
}

export function subscribeUsers(
  onData: (users: AppUser[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as AppUser));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeUserInvites(
  onData: (invites: UserInvite[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'userInvites';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UserInvite, 'id'>),
        }))
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export interface CreateAccountInput {
  fullName: string;
  email: string;
  password?: string;
  role: UserRole;
  permissions: UserPermissions;
  supplierId?: string;
}

export async function createManagedAccount(
  input: CreateAccountInput,
  currentUser: AppUser
): Promise<{ mode: 'auth_created' | 'invite_created'; id: string }> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.fullName.trim().slice(0, 120);

  if (input.role === UserRole.SUPPLIER && !input.supplierId) {
    throw new Error('Please assign a Supplier organization to this Supplier account.');
  }

  // Enforce 5 active administrator limit upfront before creating Auth user
  if (input.role === UserRole.ADMINISTRATOR) {
    const stats = await fetchAdminStats();
    if (stats.activeAdminCount >= 5) {
      throw new Error(
        'Maximum limit of 5 active administrator accounts reached. Deactivate an existing administrator first.'
      );
    }
  }

  // 1. Try deployed Cloud Function if password provided
  if (input.password) {
    try {
      const fn = httpsCallable<CreateAccountInput, { uid: string }>(functions, 'createManagedUser');
      const res = await fn({
        fullName: cleanName,
        email: cleanEmail,
        password: input.password,
        role: input.role,
        permissions: input.permissions,
        supplierId: input.supplierId || '',
      });
      return { mode: 'auth_created', id: res.data.uid };
    } catch (fnError: unknown) {
      const msg = fnError instanceof Error ? fnError.message : String(fnError);
      if (msg.includes('already-exists') || msg.includes('resource-exhausted') || msg.includes('permission-denied')) {
        throw fnError;
      }
      // Fall through to Starter-Tier secondary Auth provisioning
    }

    const secondaryAuth = getSecondaryAuth();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, input.password);
    await sendEmailVerification(cred.user).catch(() => {});
    const newUid = cred.user.uid;
    await signOut(secondaryAuth).catch(() => {});

    const statsRef = doc(db, 'systemMeta', 'adminStats');
    const userRef = doc(db, 'users', newUid);
    const adminRef = doc(db, 'admins', newUid);
    const logRef = doc(collection(db, 'activityLogs'));

    await runTransaction(db, async (tx) => {
      const statsSnap = await tx.get(statsRef);
      const currentAdminCount = Number(statsSnap.data()?.activeAdminCount || 0);

      if (input.role === UserRole.ADMINISTRATOR) {
        if (currentAdminCount >= 5) {
          throw new Error('Maximum limit of 5 active administrator accounts reached.');
        }
        tx.update(statsRef, {
          activeAdminCount: currentAdminCount + 1,
          updatedAt: serverTimestamp(),
        });
        tx.set(adminRef, {
          uid: newUid,
          email: cleanEmail,
          status: AccountStatus.ACTIVE,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(userRef, {
        uid: newUid,
        fullName: cleanName,
        email: cleanEmail,
        role: input.role,
        permissions: input.permissions,
        supplierId: input.supplierId || '',
        status: AccountStatus.ACTIVE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(logRef, {
        userId: currentUser.uid,
        userName: currentUser.fullName.slice(0, 120),
        userRole: currentUser.role,
        action: 'USER_ACCOUNT_CREATED',
        description: `Created ${input.role} account for ${cleanName} (${cleanEmail}).`,
        targetId: newUid,
        timestamp: serverTimestamp(),
      });
    });

    return { mode: 'auth_created', id: newUid };
  }

  // 2. Invite-only mode (for Google Sign-In Worker / Supplier / Administrator onboarding)
  const inviteId = emailToInviteId(cleanEmail);
  const inviteRef = doc(db, 'userInvites', inviteId);
  const logRef = doc(collection(db, 'activityLogs'));

  await runTransaction(db, async (tx) => {
    const existing = await tx.get(inviteRef);
    if (existing.exists() && !existing.data()?.claimed) {
      throw new Error(`An active pending invite already exists for ${cleanEmail}.`);
    }

    tx.set(inviteRef, {
      email: cleanEmail,
      fullName: cleanName,
      role: input.role,
      permissions: input.permissions,
      supplierId: input.supplierId || '',
      status: AccountStatus.ACTIVE,
      claimed: false,
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(logRef, {
      userId: currentUser.uid,
      userName: currentUser.fullName.slice(0, 120),
      userRole: currentUser.role,
      action: 'USER_INVITE_CREATED',
      description: `Issued Google Sign-In authorization for ${cleanName} (${cleanEmail}) as ${input.role}.`,
      targetId: inviteId,
      timestamp: serverTimestamp(),
    });
  });

  return { mode: 'invite_created', id: inviteId };
}

export async function updateManagedAccount(
  targetUser: AppUser,
  updates: {
    fullName?: string;
    role?: UserRole;
    permissions?: UserPermissions;
    supplierId?: string;
    status?: AccountStatus;
  },
  currentUser: AppUser
): Promise<void> {
  if (targetUser.uid === currentUser.uid) {
    if (updates.status === AccountStatus.INACTIVE) {
      throw new Error('You cannot deactivate your own active administrator account.');
    }
    if (updates.role && updates.role !== currentUser.role) {
      throw new Error('You cannot demote or change your own role.');
    }
  }

  const nextRole = updates.role ?? targetUser.role;
  const nextStatus = updates.status ?? targetUser.status;
  const wasActiveAdmin =
    targetUser.role === UserRole.ADMINISTRATOR && targetUser.status === AccountStatus.ACTIVE;
  const willBeActiveAdmin =
    nextRole === UserRole.ADMINISTRATOR && nextStatus === AccountStatus.ACTIVE;

  const userRef = doc(db, 'users', targetUser.uid);
  const adminRef = doc(db, 'admins', targetUser.uid);
  const statsRef = doc(db, 'systemMeta', 'adminStats');
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const statsSnap = await tx.get(statsRef);
      const adminSnap = await tx.get(adminRef);
      const currentCount = Number(statsSnap.data()?.activeAdminCount || 0);

      let nextCount = currentCount;
      if (!wasActiveAdmin && willBeActiveAdmin) nextCount += 1;
      else if (wasActiveAdmin && !willBeActiveAdmin) nextCount = Math.max(0, nextCount - 1);

      if (nextCount > 5) {
        throw new Error(
          'Maximum limit of 5 active administrator accounts reached. Deactivate another administrator first.'
        );
      }
      if (wasActiveAdmin && !willBeActiveAdmin && nextCount < 1) {
        throw new Error('At least 1 active administrator must remain in the system.');
      }

      if (nextCount !== currentCount) {
        tx.update(statsRef, {
          activeAdminCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      }

      if (nextRole === UserRole.ADMINISTRATOR) {
        if (adminSnap.exists()) {
          tx.update(adminRef, {
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(adminRef, {
            uid: targetUser.uid,
            email: targetUser.email,
            status: nextStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (adminSnap.exists()) {
        tx.update(adminRef, {
          status: AccountStatus.INACTIVE,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(userRef, {
        fullName: (updates.fullName ?? targetUser.fullName).trim().slice(0, 120),
        role: nextRole,
        permissions: updates.permissions ?? targetUser.permissions,
        supplierId: updates.supplierId ?? targetUser.supplierId ?? '',
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      tx.set(logRef, {
        userId: currentUser.uid,
        userName: currentUser.fullName.slice(0, 120),
        userRole: currentUser.role,
        action: 'USER_ACCOUNT_UPDATED',
        description: `Updated account ${targetUser.email} (Role: ${nextRole}, Status: ${nextStatus}).`,
        targetId: targetUser.uid,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Maximum limit') ||
        error.message.includes('At least 1') ||
        error.message.includes('cannot'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function deleteInvite(inviteId: string, email: string, currentUser: AppUser): Promise<void> {
  try {
    await deleteDoc(doc(db, 'userInvites', inviteId));
    await logActivity({
      user: currentUser,
      action: 'USER_INVITE_REVOKED',
      description: `Revoked pending authorization invite for ${email}.`,
      targetId: inviteId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `userInvites/${inviteId}`);
  }
}

export async function sendUserPasswordReset(email: string, currentUser?: AppUser): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
  if (currentUser) {
    await logActivity({
      user: currentUser,
      action: 'PASSWORD_RESET_SENT',
      description: `Sent password reset email to ${email.trim()}.`,
    }).catch(() => {});
  }
}
