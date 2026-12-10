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
  where,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { AppUser, MovementType, PaymentMethod, Sale, SaleItem, UserRole } from '../types';
import { handleFirestoreError, OperationType } from './firestoreError';

export interface CartLineInput {
  productId: string;
  quantity: number;
}

export interface ProcessSaleInput {
  items: CartLineInput[];
  paymentMethod: PaymentMethod;
  customerName?: string;
  user: AppUser;
}

function generateInvoiceNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `INV-${y}${m}${d}-${rand}`;
}

export function subscribeSales(
  user: AppUser,
  onData: (sales: Sale[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'sales';
  if (user.role === UserRole.SUPPLIER) {
    onData([]);
    return () => {};
  }

  const canViewAll =
    user.role === UserRole.ADMINISTRATOR || Boolean(user.permissions?.canViewReports);

  const q = canViewAll
    ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(250))
    : query(
        collection(db, path),
        where('processedBy', '==', user.uid),
        orderBy('createdAt', 'desc'),
        limit(100)
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Sale[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Sale, 'id'>),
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

export async function processSaleCheckout({
  items,
  paymentMethod,
  customerName,
  user,
}: ProcessSaleInput): Promise<Sale> {
  if (!items.length) {
    throw new Error('Cart is empty. Add at least one product before checking out.');
  }
  if (items.length > 100) {
    throw new Error('A single invoice supports at most 100 line items.');
  }

  const saleRef = doc(collection(db, 'sales'));
  const invoiceNumber = generateInvoiceNumber();

  try {
    const createdSale = await runTransaction(db, async (tx) => {
      // 1. Read all product documents first
      const productReads = await Promise.all(
        items.map(async (line) => {
          const qty = Math.floor(Number(line.quantity));
          if (!Number.isFinite(qty) || qty <= 0) {
            throw new Error('Every cart item must have a positive whole quantity.');
          }
          const ref = doc(db, 'products', line.productId);
          const snap = await tx.get(ref);
          if (!snap.exists()) {
            throw new Error(`Product (${line.productId}) was not found.`);
          }
          const data = snap.data();
          if (data.isArchived) {
            throw new Error(`Product "${data.name}" is archived and cannot be sold.`);
          }
          const currentStock = Number(data.stockQuantity || 0);
          if (currentStock < qty) {
            throw new Error(
              `Insufficient stock for "${data.name}": requested ${qty}, available ${currentStock}.`
            );
          }
          return { ref, data, qty, currentStock };
        })
      );

      // 2. Compute totals with immutable price/cost snapshots
      let totalAmount = 0;
      let totalCost = 0;
      const saleItems: SaleItem[] = [];

      for (const entry of productReads) {
        const unitPrice = Number(entry.data.sellingPrice || 0);
        const unitCost = Number(entry.data.costPrice || 0);
        const subtotal = Number((unitPrice * entry.qty).toFixed(2));
        totalAmount += subtotal;
        totalCost += Number((unitCost * entry.qty).toFixed(2));

        saleItems.push({
          productId: entry.ref.id,
          productName: String(entry.data.name).slice(0, 150),
          sku: String(entry.data.sku).slice(0, 64),
          quantity: entry.qty,
          unitPrice,
          unitCost,
          subtotal,
        });
      }

      totalAmount = Number(totalAmount.toFixed(2));
      totalCost = Number(totalCost.toFixed(2));
      const estimatedProfit = Number((totalAmount - totalCost).toFixed(2));

      // 3. Apply all product updates and ledger writes
      for (const entry of productReads) {
        const newStock = entry.currentStock - entry.qty;
        const newTotalSold = Number(entry.data.totalSold || 0) + entry.qty;

        tx.update(entry.ref, {
          stockQuantity: newStock,
          totalSold: newTotalSold,
          updatedAt: serverTimestamp(),
        });

        const movementRef = doc(collection(db, 'stockMovements'));
        tx.set(movementRef, {
          productId: entry.ref.id,
          productName: String(entry.data.name).slice(0, 150),
          movementType: MovementType.SALE,
          quantity: entry.qty,
          previousStock: entry.currentStock,
          newStock,
          reason: `POS Sale ${invoiceNumber}`,
          performedBy: user.uid,
          performedByName: user.fullName.slice(0, 120),
          createdAt: serverTimestamp(),
        });
      }

      const salePayload = {
        invoiceNumber,
        items: saleItems,
        totalAmount,
        totalCost,
        estimatedProfit,
        paymentMethod,
        customerName: (customerName || '').trim().slice(0, 120),
        processedBy: user.uid,
        processedByName: user.fullName.slice(0, 120),
        createdAt: serverTimestamp(),
      };

      tx.set(saleRef, salePayload);

      const logRef = doc(collection(db, 'activityLogs'));
      tx.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: 'SALE_COMPLETED',
        description: `Processed sale ${invoiceNumber} (${saleItems.length} item line(s), Total: ${totalAmount.toFixed(2)}, ${paymentMethod}).`,
        targetId: saleRef.id,
        timestamp: serverTimestamp(),
      });

      return {
        id: saleRef.id,
        ...salePayload,
        createdAt: null,
      } as Sale;
    });

    return createdSale;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Insufficient stock') ||
        error.message.includes('archived') ||
        error.message.includes('not found') ||
        error.message.includes('positive whole'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'sales');
  }
}
