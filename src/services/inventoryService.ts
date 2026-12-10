import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { AppUser, MovementType, StockMovement } from '../types';
import { handleFirestoreError, OperationType } from './firestoreError';

export function subscribeStockMovements(
  onData: (movements: StockMovement[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'stockMovements';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: StockMovement[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StockMovement, 'id'>),
      }));
      onData(list);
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

export async function restockProduct(
  productId: string,
  quantity: number,
  reason: string,
  user: AppUser
): Promise<void> {
  const cleanQty = Math.floor(Number(quantity));
  if (!Number.isFinite(cleanQty) || cleanQty <= 0) {
    throw new Error('Restock quantity must be a positive whole number.');
  }

  const productRef = doc(db, 'products', productId);
  const movementRef = doc(collection(db, 'stockMovements'));
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(productRef);
      if (!prodSnap.exists()) {
        throw new Error('Product not found.');
      }
      const prod = prodSnap.data();
      const previousStock = Number(prod.stockQuantity || 0);
      const newStock = previousStock + cleanQty;

      tx.update(productRef, {
        stockQuantity: newStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(movementRef, {
        productId,
        productName: String(prod.name).slice(0, 150),
        movementType: MovementType.STOCK_IN,
        quantity: cleanQty,
        previousStock,
        newStock,
        reason: (reason.trim() || 'Manual restock').slice(0, 300),
        performedBy: user.uid,
        performedByName: user.fullName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      tx.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: 'INVENTORY_RESTOCK',
        description: `Restocked "${prod.name}" by +${cleanQty} units (${previousStock} -> ${newStock}). Reason: ${reason.trim() || 'Manual restock'}.`,
        targetId: productId,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Restock quantity')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function adjustStock(
  productId: string,
  mode: 'add' | 'subtract' | 'set',
  value: number,
  reason: string,
  user: AppUser
): Promise<void> {
  const cleanVal = Math.floor(Number(value));
  if (!Number.isFinite(cleanVal) || cleanVal < 0) {
    throw new Error('Adjustment value must be a non-negative whole number.');
  }
  if (!reason.trim()) {
    throw new Error('A reason is required for manual stock adjustments.');
  }

  const productRef = doc(db, 'products', productId);
  const movementRef = doc(collection(db, 'stockMovements'));
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(productRef);
      if (!prodSnap.exists()) {
        throw new Error('Product not found.');
      }
      const prod = prodSnap.data();
      const previousStock = Number(prod.stockQuantity || 0);

      let newStock = previousStock;
      if (mode === 'add') newStock = previousStock + cleanVal;
      else if (mode === 'subtract') newStock = previousStock - cleanVal;
      else newStock = cleanVal;

      if (newStock < 0) {
        throw new Error(
          `Adjustment would result in negative stock (${newStock}). Available stock is ${previousStock}.`
        );
      }

      const delta = Math.abs(newStock - previousStock);
      const movementType =
        newStock < previousStock && mode === 'subtract'
          ? MovementType.STOCK_OUT
          : MovementType.ADJUSTMENT;

      tx.update(productRef, {
        stockQuantity: newStock,
        updatedAt: serverTimestamp(),
      });

      tx.set(movementRef, {
        productId,
        productName: String(prod.name).slice(0, 150),
        movementType,
        quantity: delta,
        previousStock,
        newStock,
        reason: reason.trim().slice(0, 300),
        performedBy: user.uid,
        performedByName: user.fullName.slice(0, 120),
        createdAt: serverTimestamp(),
      });

      tx.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: 'STOCK_ADJUSTMENT',
        description: `Adjusted "${prod.name}" stock from ${previousStock} to ${newStock}. Reason: ${reason.trim()}.`,
        targetId: productId,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('negative stock') ||
        error.message.includes('Adjustment value') ||
        error.message.includes('reason is required'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}
