import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { AccountStatus, AdminStats, AppUser } from '../types';
import {
  bootstrapFirstAdmin,
  fetchAdminStats,
  resolveAuthenticatedUser,
} from '../services/userService';
import { getFriendlyErrorMessage } from '../services/firestoreError';

interface AuthContextValue {
  authReady: boolean;
  loadingProfile: boolean;
  firebaseUser: FirebaseUser | null;
  appUser: AppUser | null;
  adminStats: AdminStats;
  needsBootstrap: boolean;
  uninvited: boolean;
  emailUnverified: boolean;
  authError: string | null;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerFirstAdminWithEmail: (
    fullName: string,
    email: string,
    password: string,
    verificationCode: string
  ) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  completeBootstrapForCurrentUser: (fullName: string, verificationCode?: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshSession: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [adminStats, setAdminStats] = useState<AdminStats>({
    activeAdminCount: 0,
    bootstrapCompleted: false,
  });
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [uninvited, setUninvited] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserContext = useCallback(async (user: FirebaseUser | null) => {
    setLoadingProfile(true);
    setAuthError(null);

    try {
      const stats = await fetchAdminStats();
      setAdminStats(stats);

      if (!user) {
        setAppUser(null);
        setNeedsBootstrap(false);
        setUninvited(false);
        return;
      }

      if (!user.emailVerified) {
        setAppUser(null);
        setNeedsBootstrap(!stats.bootstrapCompleted);
        setUninvited(false);
        return;
      }

      const resolved = await resolveAuthenticatedUser(user);
      setAppUser(resolved.profile);
      setNeedsBootstrap(resolved.needsBootstrap);
      setUninvited(resolved.uninvited);
    } catch (err) {
      setAuthError(getFriendlyErrorMessage(err));
    } finally {
      setLoadingProfile(false);
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void loadUserContext(user);
    });
    return unsubscribeAuth;
  }, [loadUserContext]);

  // Live listen to own user record once authenticated & active so status/permission revocations take effect immediately
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !appUser) return;
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setAppUser(snap.data() as AppUser);
        }
      },
      () => {
        // Handled by auth context
      }
    );
    return unsub;
  }, [firebaseUser, appUser?.uid]);

  const loginWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await loadUserContext(cred.user);
  };

  const registerFirstAdminWithEmail = async (
    fullName: string,
    email: string,
    password: string,
    verificationCode: string
  ) => {
    setAuthError(null);
    const stats = await fetchAdminStats();
    if (stats.bootstrapCompleted) {
      throw new Error(
        'Initial administrator registration is permanently closed. Contact an active administrator.'
      );
    }

    // Verify secret code on server BEFORE creating Firebase Auth account
    const resp = await fetch('/api/auth/verify-bootstrap-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: verificationCode.trim() }),
    });
    const check = (await resp.json()) as { configured: boolean; valid: boolean };
    if (check.configured && !check.valid) {
      throw new Error('Invalid administrator verification code.');
    }
    if (!check.configured && email.trim().toLowerCase() !== 'erichpaulmahinay@gmail.com') {
      throw new Error(
        'Server bootstrap secret is not configured in preview. Sign in with Google as the authorized owner account or configure ADMIN_BOOTSTRAP_CODE.'
      );
    }

    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await sendEmailVerification(cred.user).catch(() => {});

    if (cred.user.emailVerified) {
      const profile = await bootstrapFirstAdmin({
        firebaseUser: cred.user,
        fullName,
        verificationCode,
      });
      setAppUser(profile);
      setNeedsBootstrap(false);
    } else {
      await loadUserContext(cred.user);
    }
  };

  const loginWithGoogle = async () => {
    setAuthError(null);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    await loadUserContext(cred.user);
  };

  const completeBootstrapForCurrentUser = async (
    fullName: string,
    verificationCode?: string
  ) => {
    if (!auth.currentUser) throw new Error('You must sign in first.');
    const profile = await bootstrapFirstAdmin({
      firebaseUser: auth.currentUser,
      fullName,
      verificationCode,
    });
    const stats = await fetchAdminStats();
    setAdminStats(stats);
    setAppUser(profile);
    setNeedsBootstrap(false);
    setUninvited(false);
  };

  const resendVerification = async () => {
    if (!auth.currentUser) throw new Error('No authenticated session.');
    await sendEmailVerification(auth.currentUser);
  };

  const refreshSession = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    setFirebaseUser(auth.currentUser);
    await loadUserContext(auth.currentUser);
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const logout = async () => {
    await signOut(auth);
    setAppUser(null);
    setNeedsBootstrap(false);
    setUninvited(false);
  };

  const emailUnverified = Boolean(firebaseUser && !firebaseUser.emailVerified);
  const isInactive = appUser?.status === AccountStatus.INACTIVE;

  return (
    <AuthContext.Provider
      value={{
        authReady,
        loadingProfile,
        firebaseUser,
        appUser: isInactive ? appUser : appUser,
        adminStats,
        needsBootstrap,
        uninvited,
        emailUnverified,
        authError,
        loginWithEmail,
        registerFirstAdminWithEmail,
        loginWithGoogle,
        completeBootstrapForCurrentUser,
        resendVerification,
        refreshSession,
        requestPasswordReset,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
