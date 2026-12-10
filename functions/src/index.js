const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');

admin.initializeApp();

const db = admin.firestore();
const authAdmin = admin.auth();

// Secret stored in Google Cloud / Firebase Functions Secret Manager:
// Run: firebase functions:secrets:set ADMIN_BOOTSTRAP_CODE
const ADMIN_BOOTSTRAP_CODE = defineSecret('ADMIN_BOOTSTRAP_CODE');

const DEFAULT_ADMIN_PERMISSIONS = {
  canProcessSales: true,
  canRestock: true,
  canAdjustStock: true,
  canManageProducts: true,
  canViewReports: true,
  canManageSuppliers: true,
  canUpdateSupplyRequests: true,
};

function timingSafeMatch(input, secret) {
  const a = Buffer.from(String(input || ''), 'utf8');
  const b = Buffer.from(String(secret || ''), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Bootstraps the very first Administrator account when zero active admins exist.
 * Validates the verification secret from Firebase Functions Secret Manager
 * and permanently locks public administrator bootstrap once completed.
 */
exports.bootstrapFirstAdmin = onCall(
  { secrets: [ADMIN_BOOTSTRAP_CODE] },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'Authentication is required.');
    }
    if (!request.auth.token.email_verified) {
      throw new HttpsError('failed-precondition', 'Email must be verified first.');
    }

    const { fullName, verificationCode } = request.data || {};
    const expectedCode = ADMIN_BOOTSTRAP_CODE.value();

    if (!timingSafeMatch(verificationCode, expectedCode)) {
      throw new HttpsError('permission-denied', 'Invalid administrator bootstrap verification code.');
    }

    const uid = request.auth.uid;
    const email = String(request.auth.token.email || '').toLowerCase();
    const cleanName = String(fullName || request.auth.token.name || 'System Administrator')
      .trim()
      .slice(0, 120);

    const statsRef = db.collection('systemMeta').doc('adminStats');
    const adminRef = db.collection('admins').doc(uid);
    const userRef = db.collection('users').doc(uid);
    const logRef = db.collection('activityLogs').doc();

    await db.runTransaction(async (tx) => {
      const statsSnap = await tx.get(statsRef);
      if (statsSnap.exists && statsSnap.data().bootstrapCompleted) {
        throw new HttpsError(
          'already-exists',
          'Initial administrator bootstrap is already complete. Public admin registration is permanently disabled.'
        );
      }

      const now = admin.firestore.FieldValue.serverTimestamp();

      tx.set(statsRef, {
        activeAdminCount: 1,
        bootstrapCompleted: true,
        updatedAt: now,
      });

      tx.set(adminRef, {
        uid,
        email,
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      });

      tx.set(userRef, {
        uid,
        fullName: cleanName,
        email,
        role: 'Administrator',
        permissions: DEFAULT_ADMIN_PERMISSIONS,
        supplierId: '',
        status: 'Active',
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      });

      tx.set(logRef, {
        userId: uid,
        userName: cleanName,
        userRole: 'Administrator',
        action: 'ADMIN_BOOTSTRAPPED',
        description: `Bootstrapped initial administrator ${email} via Cloud Function.`,
        targetId: uid,
        timestamp: now,
      });
    });

    await authAdmin.setCustomUserClaims(uid, { role: 'Administrator' });

    return { success: true, uid };
  }
);

/**
 * Privileged account creation callable restricted to Active Administrators.
 * Enforces the maximum 5 active administrator limit atomically.
 */
exports.createManagedUser = onCall(async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const callerUid = request.auth.uid;
  const callerAdminSnap = await db.collection('admins').doc(callerUid).get();
  if (!callerAdminSnap.exists || callerAdminSnap.data().status !== 'Active') {
    throw new HttpsError('permission-denied', 'Only active administrators may create user accounts.');
  }

  const { fullName, email, password, role, permissions, supplierId } = request.data || {};
  if (!fullName || !email || !password || !['Administrator', 'Worker', 'Supplier'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Missing or invalid user creation fields.');
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanName = String(fullName).trim().slice(0, 120);

  if (role === 'Administrator') {
    const statsSnap = await db.collection('systemMeta').doc('adminStats').get();
    if (statsSnap.exists && Number(statsSnap.data().activeAdminCount || 0) >= 5) {
      throw new HttpsError(
        'resource-exhausted',
        'Maximum limit of 5 active administrator accounts reached.'
      );
    }
  }

  const userRecord = await authAdmin.createUser({
    email: cleanEmail,
    password: String(password),
    displayName: cleanName,
    emailVerified: false,
  });

  const newUid = userRecord.uid;
  await authAdmin.setCustomUserClaims(newUid, { role });

  const statsRef = db.collection('systemMeta').doc('adminStats');
  const userRef = db.collection('users').doc(newUid);
  const adminRef = db.collection('admins').doc(newUid);
  const logRef = db.collection('activityLogs').doc();
  const callerDoc = await db.collection('users').doc(callerUid).get();
  const callerName = callerDoc.exists ? callerDoc.data().fullName : 'Administrator';

  try {
    await db.runTransaction(async (tx) => {
      const now = admin.firestore.FieldValue.serverTimestamp();
      if (role === 'Administrator') {
        const statsSnap = await tx.get(statsRef);
        const currentCount = statsSnap.exists ? Number(statsSnap.data().activeAdminCount || 0) : 0;
        if (currentCount >= 5) {
          throw new HttpsError(
            'resource-exhausted',
            'Maximum limit of 5 active administrator accounts reached.'
          );
        }
        tx.update(statsRef, {
          activeAdminCount: currentCount + 1,
          updatedAt: now,
        });
        tx.set(adminRef, {
          uid: newUid,
          email: cleanEmail,
          status: 'Active',
          createdAt: now,
          updatedAt: now,
        });
      }

      tx.set(userRef, {
        uid: newUid,
        fullName: cleanName,
        email: cleanEmail,
        role,
        permissions: permissions || {},
        supplierId: String(supplierId || ''),
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      });

      tx.set(logRef, {
        userId: callerUid,
        userName: callerName,
        userRole: 'Administrator',
        action: 'USER_ACCOUNT_CREATED',
        description: `Created ${role} account for ${cleanName} (${cleanEmail}).`,
        targetId: newUid,
        timestamp: now,
      });
    });
  } catch (err) {
    await authAdmin.deleteUser(newUid).catch(() => {});
    throw err;
  }

  return { uid: newUid };
});
