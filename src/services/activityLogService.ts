import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { ActivityLog, AppUser, UserRole } from '../types';
import { handleFirestoreError, OperationType } from './firestoreError';

export interface LogActivityParams {
  user: Pick<AppUser, 'uid' | 'fullName' | 'role'>;
  action: string;
  description: string;
  targetId?: string;
}

export async function logActivity({
  user,
  action,
  description,
  targetId,
}: LogActivityParams): Promise<void> {
  const path = 'activityLogs';
  try {
    const ref = doc(collection(db, path));
    const payload: Record<string, unknown> = {
      userId: user.uid,
      userName: (user.fullName || 'System User').slice(0, 120),
      userRole: user.role,
      action: action.slice(0, 80),
      description: description.slice(0, 500),
      timestamp: serverTimestamp(),
    };
    if (targetId) {
      payload.targetId = targetId.slice(0, 128);
    }
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeActivityLogs(
  user: AppUser,
  onData: (logs: ActivityLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'activityLogs';
  const baseRef = collection(db, path);
  const q =
    user.role === UserRole.ADMINISTRATOR
      ? query(baseRef, orderBy('timestamp', 'desc'), limit(150))
      : query(
          baseRef,
          where('userId', '==', user.uid),
          orderBy('timestamp', 'desc'),
          limit(100)
        );

  return onSnapshot(
    q,
    (snapshot) => {
      const logs: ActivityLog[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ActivityLog, 'id'>),
      }));
      onData(logs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}
