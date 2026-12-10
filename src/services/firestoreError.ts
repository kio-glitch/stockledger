import { auth } from '../firebase/config';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getFriendlyErrorMessage(error: unknown): string {
  if (!error) return 'An unexpected error occurred.';
  const raw = error instanceof Error ? error.message : String(error);

  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return `Access denied for ${parsed.operationType || 'operation'} on ${parsed.path || 'record'}. Check your account role, email verification, or permissions.`;
      }
      if (parsed.error.includes('Quota exceeded')) {
        return 'Daily Firestore quota exceeded. Quota resets at midnight Pacific Time.';
      }
      return parsed.error;
    }
  } catch {
    // Non-JSON error message
  }

  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not enabled on this Firebase project yet. Use "Continue with Google" to sign in immediately, or enable Email/Password in Firebase Console -> Authentication -> Sign-in method.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email address already exists.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Invalid email or password.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a moment and try again.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completion.';
  }
  if (raw.includes('Missing or insufficient permissions')) {
    return 'You do not have permission to perform this action.';
  }
  if (raw.includes('Quota exceeded')) {
    return 'Daily Firestore quota exceeded. Quota resets at midnight Pacific Time.';
  }
  return raw;
}
