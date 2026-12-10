import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  AccountStatus,
  AppUser,
  MovementType,
  Supplier,
  SupplyRequest,
  SupplyRequestStatus,
  UserRole,
} from '../types';
import { logActivity } from './activityLogService';
import { handleFirestoreError, OperationType } from './firestoreError';

export interface SupplierInput {
  companyName: string;
  contactPerson: string;
  email: string;
  phone?: string;
  address?: string;
  status?: AccountStatus;
}

export function subscribeSuppliers(
  user: AppUser,
  onData: (suppliers: Supplier[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'suppliers';
  if (user.role === UserRole.SUPPLIER) {
    if (!user.supplierId) {
      onData([]);
      return () => {};
    }
    const singleRef = doc(db, path, user.supplierId);
    return onSnapshot(
      singleRef,
      (snap) => {
        if (snap.exists()) {
          onData([{ id: snap.id, ...(snap.data() as Omit<Supplier, 'id'>) }]);
        } else {
          onData([]);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, `${path}/${user.supplierId}`);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) onError(wrapped);
        }
      }
    );
  }

  const canReadSuppliers =
    user.role === UserRole.ADMINISTRATOR ||
    Boolean(user.permissions?.canManageSuppliers) ||
    Boolean(user.permissions?.canRestock);

  if (!canReadSuppliers) {
    onData([]);
    return () => {};
  }

  const q = query(collection(db, path), orderBy('companyName', 'asc'), limit(120));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Supplier, 'id'>),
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

export async function createSupplier(input: SupplierInput, user: AppUser): Promise<string> {
  const ref = doc(collection(db, 'suppliers'));
  try {
    await setDoc(ref, {
      companyName: input.companyName.trim().slice(0, 150),
      contactPerson: input.contactPerson.trim().slice(0, 120),
      email: input.email.trim().toLowerCase().slice(0, 254),
      phone: (input.phone || '').trim().slice(0, 40),
      address: (input.address || '').trim().slice(0, 300),
      status: input.status || AccountStatus.ACTIVE,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logActivity({
      user,
      action: 'SUPPLIER_CREATED',
      description: `Added supplier "${input.companyName.trim()}" (${input.email.trim()}).`,
      targetId: ref.id,
    });

    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `suppliers/${ref.id}`);
  }
}

export async function updateSupplier(
  supplierId: string,
  input: Partial<SupplierInput>,
  user: AppUser
): Promise<void> {
  const ref = doc(db, 'suppliers', supplierId);
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (input.companyName !== undefined) payload.companyName = input.companyName.trim().slice(0, 150);
    if (input.contactPerson !== undefined) payload.contactPerson = input.contactPerson.trim().slice(0, 120);
    if (input.email !== undefined) payload.email = input.email.trim().toLowerCase().slice(0, 254);
    if (input.phone !== undefined) payload.phone = input.phone.trim().slice(0, 40);
    if (input.address !== undefined) payload.address = input.address.trim().slice(0, 300);
    if (input.status !== undefined) payload.status = input.status;

    await updateDoc(ref, payload);

    await logActivity({
      user,
      action: 'SUPPLIER_UPDATED',
      description: `Updated supplier "${input.companyName || supplierId}" (${input.status || 'details updated'}).`,
      targetId: supplierId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `suppliers/${supplierId}`);
  }
}

export async function deleteSupplier(supplier: Supplier, user: AppUser): Promise<void> {
  const ref = doc(db, 'suppliers', supplier.id);
  try {
    await deleteDoc(ref);
    await logActivity({
      user,
      action: 'SUPPLIER_DELETED',
      description: `Deleted supplier "${supplier.companyName}".`,
      targetId: supplier.id,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `suppliers/${supplier.id}`);
  }
}

export function subscribeSupplyRequests(
  user: AppUser,
  onData: (requests: SupplyRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'supplyRequests';
  if (user.role === UserRole.SUPPLIER) {
    if (!user.supplierId) {
      onData([]);
      return () => {};
    }
    const q = query(
      collection(db, path),
      where('supplierId', '==', user.supplierId),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        onData(
          snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SupplyRequest, 'id'>),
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

  const canReadRequests =
    user.role === UserRole.ADMINISTRATOR ||
    Boolean(user.permissions?.canManageSuppliers) ||
    Boolean(user.permissions?.canRestock);

  if (!canReadRequests) {
    onData([]);
    return () => {};
  }

  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SupplyRequest, 'id'>),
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

export async function createSupplyRequest(
  params: {
    supplierId: string;
    supplierName: string;
    productId: string;
    productName: string;
    requestedQuantity: number;
    notes?: string;
  },
  user: AppUser
): Promise<string> {
  const qty = Math.floor(Number(params.requestedQuantity));
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Requested quantity must be at least 1.');
  }

  const ref = doc(collection(db, 'supplyRequests'));
  try {
    await setDoc(ref, {
      supplierId: params.supplierId,
      supplierName: params.supplierName.slice(0, 150),
      productId: params.productId,
      productName: params.productName.slice(0, 150),
      requestedQuantity: qty,
      status: SupplyRequestStatus.PENDING,
      notes: (params.notes || '').trim().slice(0, 500),
      requestedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logActivity({
      user,
      action: 'SUPPLY_REQUEST_CREATED',
      description: `Requested ${qty} units of "${params.productName}" from "${params.supplierName}".`,
      targetId: ref.id,
    });

    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `supplyRequests/${ref.id}`);
  }
}

export async function updateSupplyRequestBySupplier(
  requestId: string,
  status: SupplyRequestStatus.APPROVED | SupplyRequestStatus.PROCESSING | SupplyRequestStatus.REJECTED,
  approvedQuantity: number | undefined,
  notes: string,
  user: AppUser
): Promise<void> {
  const ref = doc(db, 'supplyRequests', requestId);
  try {
    const payload: Record<string, unknown> = {
      status,
      notes: notes.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    };
    if (approvedQuantity !== undefined && Number.isFinite(approvedQuantity)) {
      payload.approvedQuantity = Math.max(0, Math.floor(approvedQuantity));
    }

    await updateDoc(ref, payload);

    await logActivity({
      user,
      action: 'SUPPLY_REQUEST_STATUS_UPDATED',
      description: `Supplier updated supply request #${requestId.slice(0, 8)} to ${status}.`,
      targetId: requestId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `supplyRequests/${requestId}`);
  }
}

/**
 * Explicit warehouse/admin receiving action on Approved or Processing supply requests.
 * Runs atomically in a transaction and guards against Completed/Rejected states so stock
 * can never be incremented twice for the same request.
 */
export async function receiveSupplyRequest(
  requestId: string,
  receivedQuantity: number,
  notes: string,
  user: AppUser
): Promise<void> {
  const cleanQty = Math.floor(Number(receivedQuantity));
  if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
    throw new Error('Received quantity must be a positive whole number.');
  }

  const reqRef = doc(db, 'supplyRequests', requestId);
  const movementRef = doc(collection(db, 'stockMovements'));
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('Supply request not found.');
      }
      const reqData = reqSnap.data() as SupplyRequest;

      if (
        reqData.status === SupplyRequestStatus.COMPLETED ||
        reqData.status === SupplyRequestStatus.REJECTED
      ) {
        throw new Error(`Supply request is already ${reqData.status} and cannot be received again.`);
      }
      if (
        reqData.status !== SupplyRequestStatus.APPROVED &&
        reqData.status !== SupplyRequestStatus.PROCESSING
      ) {
        throw new Error(
          'Supply request must be Approved or Processing by the supplier before receiving stock.'
        );
      }

      const productRef = doc(db, 'products', reqData.productId);
      const prodSnap = await tx.get(productRef);
      if (!prodSnap.exists()) {
        throw new Error('Referenced product no longer exists.');
      }
      const prodData = prodSnap.data();
      const previousStock = Number(prodData.stockQuantity || 0);
      const newStock = previousStock + cleanQty;

      tx.update(reqRef, {
        status: SupplyRequestStatus.COMPLETED,
        receivedQuantity: cleanQty,
        receivedBy: user.uid,
        receivedAt: serverTimestamp(),
        notes: (notes.trim() || reqData.notes || '').slice(0, 500),
        updatedAt: serverTimestamp(),
      });

      tx.update(productRef, {
        stockQuantity: newStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(movementRef, {
        productId: reqData.productId,
        productName: String(prodData.name).slice(0, 150),
        movementType: MovementType.STOCK_IN,
        quantity: cleanQty,
        previousStock,
        newStock,
        reason: `Received supply request #${requestId.slice(0, 8)}`,
        performedBy: user.uid,
        performedByName: user.fullName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      tx.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: 'SUPPLY_REQUEST_RECEIVED',
        description: `Received ${cleanQty} units of "${prodData.name}" from supply request #${requestId.slice(0, 8)} (${previousStock} -> ${newStock}).`,
        targetId: requestId,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Supply request') || error.message.includes('Received quantity'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `supplyRequests/${requestId}`);
  }
}
