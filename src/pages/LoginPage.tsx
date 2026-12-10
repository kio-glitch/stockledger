import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { getFriendlyErrorMessage } from '../services/firestoreError';
import { AccountStatus } from '../types';

export function LoginPage() {
  const {
    firebaseUser,
    appUser,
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
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'signin' | 'bootstrap' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const canShowBootstrap = !adminStats.bootstrapCompleted;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      await loginWithEmail(email, password);
      showToast('Signed in successfully', 'success');
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fullName.trim() || !email.trim() || password.length < 6 || !verificationCode.trim()) {
      setFormError('Complete all fields (password minimum 6 characters) and enter the verification code.');
      return;
    }
    setBusy(true);
    try {
      await registerFirstAdminWithEmail(fullName, email, password, verificationCode);
      showToast('Administrator bootstrap initialized', 'success');
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleBootstrapCurrentUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      await completeBootstrapForCurrentUser(
        fullName || firebaseUser?.displayName || 'System Administrator',
        verificationCode || undefined
      );
      showToast('Administrator account activated', 'success');
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.trim()) {
      setFormError('Enter your account email address.');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setResetSent(true);
      showToast('Password reset email sent', 'success');
    } catch (err) {
      setFormError(getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // Deactivated account gate
  if (appUser && appUser.status === AccountStatus.INACTIVE) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
            <AlertCircle className="h-6 w-6 shrink-0" />
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Account Deactivated
            </h1>
          </div>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            Your account ({appUser.email}) has been deactivated by an administrator. Contact your
            system administrator to restore access.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-6 w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Email verification gate
  if (firebaseUser && emailUnverified) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
            <Mail className="h-6 w-6 shrink-0" />
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Verify Your Email Address
            </h1>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            A verification link was sent to <span className="font-medium text-slate-900 dark:text-slate-200">{firebaseUser.email}</span>.
            Verify your email before accessing workspace records.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void refreshSession()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800"
            >
              <RefreshCw className="h-4 w-4" />
              I Have Verified — Refresh
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await resendVerification();
                  showToast('Verification email sent', 'success');
                } catch (err) {
                  showToast('Could not send email', 'error', getFriendlyErrorMessage(err));
                }
              }}
              className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full rounded-lg px-4 py-2 text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Google/Email user completing initial admin bootstrap
  if (firebaseUser && needsBootstrap && !adminStats.bootstrapCompleted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-teal-700 dark:text-teal-400">
            <ShieldCheck className="h-6 w-6 shrink-0" />
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Initialize Primary Administrator
            </h1>
          </div>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Signed in as <span className="font-medium text-slate-900 dark:text-slate-200">{firebaseUser.email}</span>.
            Complete one-time administrator setup to initialize the database and lock public admin registration.
          </p>

          {(formError || authError) && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {formError || authError}
            </div>
          )}

          <form onSubmit={handleBootstrapCurrentUser} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName || firebaseUser.displayName || ''}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Erich Paul Mahinay"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {firebaseUser.email?.toLowerCase() !== 'erichpaulmahinay@gmail.com' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Administrator Verification Code
                </label>
                <input
                  type="password"
                  required
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  placeholder="Enter bootstrap verification code"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {busy ? 'Initializing...' : 'Activate Administrator Account'}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full rounded-lg px-4 py-2 text-sm font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
            >
              Cancel & Sign Out
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Uninvited authenticated user gate (no unrestricted public registration)
  if (firebaseUser && uninvited) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
            <Lock className="h-6 w-6 shrink-0" />
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Authorization Required
            </h1>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Your email ({firebaseUser.email}) does not have an assigned account or pending
            invitation. Public self-registration is disabled. Ask an active administrator to create
            or authorize your account.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-6 w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 px-4 py-8 dark:bg-slate-950">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          StockLedger
        </span>
        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>
      </div>

      <div className="mx-auto my-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {mode === 'signin'
              ? 'Sign in to workspace'
              : mode === 'bootstrap'
                ? 'Initial Administrator Setup'
                : 'Reset account password'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {mode === 'signin'
              ? 'Authorized administrators, workers, and suppliers.'
              : mode === 'bootstrap'
                ? 'Available only while zero administrator accounts exist.'
                : 'Receive a secure password reset link by email.'}
          </p>
        </div>

        {(formError || authError) && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{formError || authError}</span>
          </div>
        )}

        {mode === 'signin' && (
          <>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <svg className="h-4 w-4 rounded-full bg-white p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              {busy ? 'Signing in...' : 'Continue with Google'}
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span className="text-xs text-slate-400">or sign in with email</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email Address
                </label>
                <div className="relative mt-1">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setResetSent(false);
                      setMode('forgot');
                    }}
                    className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {busy ? 'Signing in...' : 'Sign In with Email'}
              </button>
            </form>

            {canShowBootstrap && (
              <div className="mt-6 border-t border-slate-200 pt-4 text-center dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setMode('bootstrap');
                  }}
                  className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                >
                  First-time setup? Register initial Administrator
                </button>
              </div>
            )}
          </>
        )}

        {mode === 'bootstrap' && canShowBootstrap && (
          <form onSubmit={handleEmailBootstrap} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <div className="relative mt-1">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Administrator Name"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@company.com"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Administrator Verification Code
              </label>
              <div className="relative mt-1">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  placeholder="Verified server-side"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {busy ? 'Creating Administrator...' : 'Create Initial Administrator'}
            </button>

            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('signin');
              }}
              className="w-full rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            {resetSent && (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Password reset instructions have been sent to {email}.</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Account Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {busy ? 'Sending...' : 'Send Reset Email'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setMode('signin');
              }}
              className="w-full rounded-lg px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>

      <p className="mx-auto text-center text-xs text-slate-400">
        StockLedger Inventory &amp; Sales Management
      </p>
    </div>
  );
}
