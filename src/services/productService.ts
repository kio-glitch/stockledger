import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Unsubscribe,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { AppUser, Product, UserRole } from '../types';
import { handleFirestoreError, OperationType } from './firestoreError';

export function normalizeSkuKey(sku: string): string {
  return sku.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
}

export function validateSkuFormat(sku: string): boolean {
  return /^[A-Za-z0-9\-_]{1,64}$/.test(sku.trim());
}

export interface ProductInput {
  name: string;
  sku: string;
  category: string;
  description?: string;
  costPrice: number;
  sellingPrice: number;
  stockQuantity: number;
  lowStockThreshold: number;
  supplierId?: string;
  imageUrl?: string;
}

export function subscribeProducts(
  user: AppUser,
  onData: (products: Product[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'products';
  const baseRef = collection(db, path);
  const q =
    user.role === UserRole.SUPPLIER
      ? query(
          baseRef,
          where('supplierId', '==', user.supplierId || '__none__'),
          orderBy('createdAt', 'desc'),
          limit(200)
        )
      : query(baseRef, orderBy('name', 'asc'), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Product[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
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

export async function createProduct(input: ProductInput, user: AppUser): Promise<string> {
  const cleanSku = input.sku.trim().toUpperCase();
  if (!validateSkuFormat(cleanSku)) {
    throw new Error('SKU must be 1-64 characters using only letters, numbers, hyphens, or underscores.');
  }
  const skuKey = normalizeSkuKey(cleanSku);
  const productRef = doc(collection(db, 'products'));
  const skuLockRef = doc(db, 'productSkus', skuKey);
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const skuSnap = await tx.get(skuLockRef);
      if (skuSnap.exists()) {
        throw new Error(`Duplicate SKU: "${cleanSku}" is already assigned to another product.`);
      }

      const payload: Record<string, unknown> = {
        name: input.name.trim().slice(0, 150),
        sku: cleanSku,
        category: input.category.trim().slice(0, 80),
        description: (input.description || '').trim().slice(0, 1000),
        costPrice: Number(input.costPrice),
        sellingPrice: Number(input.sellingPrice),
        stockQuantity: Math.max(0, Math.floor(Number(input.stockQuantity))),
        lowStockThreshold: Math.max(0, Math.floor(Number(input.lowStockThreshold))),
        totalSold: 0,
        supplierId: (input.supplierId || '').trim().slice(0, 128),
        imageUrl: (input.imageUrl || '').trim().slice(0, 500),
        isArchived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(productRef, payload);
      tx.set(skuLockRef, {
        sku: cleanSku,
        productId: productRef.id,
        createdAt: serverTimestamp(),
      });
      tx.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: 'PRODUCT_CREATED',
        description: `Created product "${input.name.trim()}" (SKU: ${cleanSku}) with initial stock ${payload.stockQuantity}.`,
        targetId: productRef.id,
        timestamp: serverTimestamp(),
      });
    });

    return productRef.id;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Duplicate SKU') || error.message.includes('SKU must'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `products/${productRef.id}`);
  }
}

export async function updateProduct(
  productId: string,
  oldSku: string,
  input: Partial<ProductInput> & { isArchived?: boolean },
  user: AppUser
): Promise<void> {
  const newSku = input.sku ? input.sku.trim().toUpperCase() : oldSku.trim().toUpperCase();
  if (!validateSkuFormat(newSku)) {
    throw new Error('SKU must be 1-64 characters using only letters, numbers, hyphens, or underscores.');
  }

  const oldSkuKey = normalizeSkuKey(oldSku);
  const newSkuKey = normalizeSkuKey(newSku);
  const productRef = doc(db, 'products', productId);
  const oldLockRef = doc(db, 'productSkus', oldSkuKey);
  const newLockRef = doc(db, 'productSkus', newSkuKey);
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(productRef);
      if (!prodSnap.exists()) {
        throw new Error('Product no longer exists.');
      }

      if (oldSkuKey !== newSkuKey) {
        const newSkuSnap = await tx.get(newLockRef);
        if (newSkuSnap.exists() && newSkuSnap.data()?.productId !== productId) {
          throw new Error(`Duplicate SKU: "${newSku}" is already assigned to another product.`);
        }
      }

      const updates: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (input.name !== undefined) updates.name = input.name.trim().slice(0, 150);
      if (input.sku !== undefined) updates.sku = newSku;
      if (input.category !== undefined) updates.category = input.category.trim().slice(0, 80);
      if (input.description !== undefined) updates.description = input.description.trim().slice(0, 1000);
      if (input.costPrice !== undefined) updates.costPrice = Number(input.costPrice);
      if (input.sellingPrice !== undefined) updates.sellingPrice = Number(input.sellingPrice);
      if (input.lowStockThreshold !== undefined) {
        updates.lowStockThreshold = Math.max(0, Math.floor(Number(input.lowStockThreshold)));
      }
      if (input.supplierId !== undefined) updates.supplierId = input.supplierId.trim().slice(0, 128);
      if (input.imageUrl !== undefined) updates.imageUrl = input.imageUrl.trim().slice(0, 500);
      if (input.isArchived !== undefined) updates.isArchived = Boolean(input.isArchived);

      tx.update(productRef, updates);

      if (oldSkuKey !== newSkuKey) {
        tx.delete(oldLockRef);
        tx.set(newLockRef, {
          sku: newSku,
          productId,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: input.isArchived ? 'PRODUCT_ARCHIVED' : 'PRODUCT_UPDATED',
        description: `Updated product "${input.name || prodSnap.data().name}" (SKU: ${newSku}).`,
        targetId: productId,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Duplicate SKU') || error.message.includes('SKU must'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function deleteOrArchiveProduct(
  product: Product,
  user: AppUser
): Promise<'deleted' | 'archived'> {
  const productRef = doc(db, 'products', product.id);
  const skuLockRef = doc(db, 'productSkus', normalizeSkuKey(product.sku));
  const logRef = doc(collection(db, 'activityLogs'));

  try {
    let referencedInSales = product.totalSold > 0;
    if (!referencedInSales) {
      const salesSnap = await getDocs(query(collection(db, 'sales'), limit(250)));
      referencedInSales = salesSnap.docs.some((saleDoc) => {
        const items = saleDoc.data()?.items as Array<{ productId?: string }> | undefined;
        return Array.isArray(items) && items.some((item) => item.productId === product.id);
      });
    }

    const batch = writeBatch(db);
    if (referencedInSales) {
      batch.update(productRef, {
        isArchived: true,
        updatedAt: serverTimestamp(),
      });
      batch.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: 'PRODUCT_ARCHIVED',
        description: `Archived product "${product.name}" (SKU: ${product.sku}) because it is referenced by existing sales records.`,
        targetId: product.id,
        timestamp: serverTimestamp(),
      });
      await batch.commit();
      return 'archived';
    }

    batch.delete(productRef);
    batch.delete(skuLockRef);
    batch.set(logRef, {
      userId: user.uid,
      userName: user.fullName.slice(0, 120),
      userRole: user.role,
      action: 'PRODUCT_DELETED',
      description: `Permanently deleted product "${product.name}" (SKU: ${product.sku}).`,
      targetId: product.id,
      timestamp: serverTimestamp(),
    });
    await batch.commit();
    return 'deleted';
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${product.id}`);
  }
}
