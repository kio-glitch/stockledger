import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  AccountStatus,
  AppUser,
  MovementType,
  PaymentMethod,
  Product,
  Sale,
  SupplyRequestStatus,
  SystemSettings,
} from '../types';
import { handleFirestoreError, OperationType } from './firestoreError';
import { normalizeSkuKey } from './productService';

export const DEFAULT_SETTINGS: SystemSettings = {
  storeName: 'StockLedger Store',
  contactEmail: '',
  contactPhone: '',
  storeAddress: '',
  currency: 'USD',
  currencySymbol: '$',
  defaultLowStockThreshold: 10,
  receiptHeader: 'Thank you for your business!',
  receiptFooter: 'Items may be returned within 7 days with original receipt.',
  taxRate: 0,
};

export function subscribeSystemSettings(
  onData: (settings: SystemSettings) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'systemSettings/general';
  return onSnapshot(
    doc(db, 'systemSettings', 'general'),
    (snap) => {
      if (snap.exists()) {
        onData({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<SystemSettings>) });
      } else {
        onData(DEFAULT_SETTINGS);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function updateSystemSettings(
  settings: SystemSettings,
  user: AppUser
): Promise<void> {
  const path = 'systemSettings/general';
  try {
    await setDoc(
      doc(db, 'systemSettings', 'general'),
      {
        storeName: settings.storeName.trim().slice(0, 120),
        contactEmail: (settings.contactEmail || '').trim().slice(0, 254),
        contactPhone: (settings.contactPhone || '').trim().slice(0, 40),
        storeAddress: (settings.storeAddress || '').trim().slice(0, 300),
        currency: settings.currency.trim().slice(0, 10) || 'USD',
        currencySymbol: settings.currencySymbol.trim().slice(0, 5) || '$',
        defaultLowStockThreshold: Math.max(0, Math.floor(Number(settings.defaultLowStockThreshold || 10))),
        receiptHeader: (settings.receiptHeader || '').trim().slice(0, 300),
        receiptFooter: (settings.receiptFooter || '').trim().slice(0, 300),
        taxRate: Math.min(100, Math.max(0, Number(settings.taxRate || 0))),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function timestampToDate(ts?: Timestamp | null): Date | null {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') return ts.toDate();
  return null;
}

export function filterSalesByDateRange(
  sales: Sale[],
  startDate: Date | null,
  endDate: Date | null
): Sale[] {
  return sales.filter((sale) => {
    const dt = timestampToDate(sale.createdAt);
    if (!dt) return false;
    if (startDate && dt < startDate) return false;
    if (endDate && dt > endDate) return false;
    return true;
  });
}

export interface SalesSummaryMetrics {
  totalRevenue: number;
  totalCost: number;
  estimatedProfit: number;
  totalOrders: number;
  totalUnitsSold: number;
  averageOrderValue: number;
}

export function computeSalesSummary(sales: Sale[]): SalesSummaryMetrics {
  let totalRevenue = 0;
  let totalCost = 0;
  let estimatedProfit = 0;
  let totalUnitsSold = 0;

  for (const s of sales) {
    totalRevenue += Number(s.totalAmount || 0);
    totalCost += Number(s.totalCost || 0);
    estimatedProfit += Number(s.estimatedProfit || 0);
    for (const item of s.items || []) {
      totalUnitsSold += Number(item.quantity || 0);
    }
  }

  const totalOrders = sales.length;
  const averageOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  return {
    totalRevenue: Number(totalRevenue.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
    estimatedProfit: Number(estimatedProfit.toFixed(2)),
    totalOrders,
    totalUnitsSold,
    averageOrderValue: Number(averageOrderValue.toFixed(2)),
  };
}

export interface DailyRevenuePoint {
  date: string;
  revenue: number;
  profit: number;
  orders: number;
}

export function computeDailyRevenueSeries(sales: Sale[]): DailyRevenuePoint[] {
  const byDay = new Map<string, DailyRevenuePoint>();
  for (const sale of sales) {
    const dt = timestampToDate(sale.createdAt);
    if (!dt) continue;
    const key = dt.toISOString().slice(0, 10);
    const existing = byDay.get(key) || { date: key, revenue: 0, profit: 0, orders: 0 };
    existing.revenue = Number((existing.revenue + Number(sale.totalAmount || 0)).toFixed(2));
    existing.profit = Number((existing.profit + Number(sale.estimatedProfit || 0)).toFixed(2));
    existing.orders += 1;
    byDay.set(key, existing);
  }
  return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export interface CategorySalesPoint {
  category: string;
  revenue: number;
  units: number;
}

export function computeCategorySalesSeries(
  sales: Sale[],
  products: Product[]
): CategorySalesPoint[] {
  const catMap = new Map<string, string>();
  for (const p of products) {
    catMap.set(p.id, p.category);
  }

  const totals = new Map<string, CategorySalesPoint>();
  for (const sale of sales) {
    for (const item of sale.items || []) {
      const cat = catMap.get(item.productId) || 'Uncategorized';
      const entry = totals.get(cat) || { category: cat, revenue: 0, units: 0 };
      entry.revenue = Number((entry.revenue + Number(item.subtotal || 0)).toFixed(2));
      entry.units += Number(item.quantity || 0);
      totals.set(cat, entry);
    }
  }
  return Array.from(totals.values()).sort((a, b) => b.revenue - a.revenue);
}

export interface BestSellerEntry {
  productId: string;
  productName: string;
  sku: string;
  quantitySold: number;
  revenueGenerated: number;
  quantitySharePct: number;
  revenueSharePct: number;
}

export function computeBestSellers(sales: Sale[]): BestSellerEntry[] {
  const map = new Map<string, { productId: string; productName: string; sku: string; qty: number; rev: number }>();
  let totalQty = 0;
  let totalRev = 0;

  for (const sale of sales) {
    for (const item of sale.items || []) {
      const qty = Number(item.quantity || 0);
      const rev = Number(item.subtotal || 0);
      totalQty += qty;
      totalRev += rev;
      const cur = map.get(item.productId) || {
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        qty: 0,
        rev: 0,
      };
      cur.qty += qty;
      cur.rev += rev;
      map.set(item.productId, cur);
    }
  }

  return Array.from(map.values()).map((entry) => ({
    productId: entry.productId,
    productName: entry.productName,
    sku: entry.sku,
    quantitySold: entry.qty,
    revenueGenerated: Number(entry.rev.toFixed(2)),
    quantitySharePct: totalQty > 0 ? Number(((entry.qty / totalQty) * 100).toFixed(1)) : 0,
    revenueSharePct: totalRev > 0 ? Number(((entry.rev / totalRev) * 100).toFixed(1)) : 0,
  }));
}

export function computePaymentMethodBreakdown(sales: Sale[]) {
  const counts = new Map<PaymentMethod, { method: PaymentMethod; count: number; total: number }>();
  for (const m of Object.values(PaymentMethod)) {
    counts.set(m, { method: m, count: 0, total: 0 });
  }
  for (const sale of sales) {
    const entry = counts.get(sale.paymentMethod) || {
      method: sale.paymentMethod,
      count: 0,
      total: 0,
    };
    entry.count += 1;
    entry.total = Number((entry.total + Number(sale.totalAmount || 0)).toFixed(2));
    counts.set(sale.paymentMethod, entry);
  }
  return Array.from(counts.values());
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (/[",\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Admin-only non-destructive demo seed (tagged isDemo: true, <= 10 docs total,
 * zero fake historical sales). Safe against duplicate SKUs via fixed demo IDs.
 */
export async function seedDemoData(user: AppUser): Promise<{ createdCount: number }> {
  const demoSuppliers = [
    {
      id: 'demo_sup_pacific',
      companyName: 'Pacific Wholesale Supply Co.',
      contactPerson: 'Elena Reyes',
      email: 'orders@pacificsupply.example',
      phone: '+1 (555) 210-4400',
      address: '420 Harbor Industrial Way, Seattle, WA',
    },
    {
      id: 'demo_sup_northstar',
      companyName: 'Northstar Office & Tech Distribution',
      contactPerson: 'Marcus Vance',
      email: 'dispatch@northstardist.example',
      phone: '+1 (555) 390-8120',
      address: '880 Commerce Blvd, Austin, TX',
    },
  ];

  const demoProducts = [
    {
      id: 'demo_prod_coffee_beans',
      name: 'Single-Origin Espresso Beans (1kg)',
      sku: 'DEMO-COF-001',
      category: 'Beverages',
      description: 'Medium-dark roast Arabica espresso beans for commercial & retail use.',
      costPrice: 14.5,
      sellingPrice: 26.0,
      stockQuantity: 42,
      lowStockThreshold: 12,
      supplierId: 'demo_sup_pacific',
    },
    {
      id: 'demo_prod_thermal_paper',
      name: '80mm Thermal POS Receipt Rolls (10-Pack)',
      sku: 'DEMO-SUP-002',
      category: 'Office Supplies',
      description: 'BPA-free high-sensitivity thermal receipt paper rolls.',
      costPrice: 8.0,
      sellingPrice: 15.5,
      stockQuantity: 6,
      lowStockThreshold: 10,
      supplierId: 'demo_sup_northstar',
    },
    {
      id: 'demo_prod_wireless_scanner',
      name: '2D Wireless Barcode Scanner',
      sku: 'DEMO-HW-003',
      category: 'Electronics',
      description: 'USB & Bluetooth handheld barcode reader with charging dock.',
      costPrice: 38.0,
      sellingPrice: 69.0,
      stockQuantity: 15,
      lowStockThreshold: 5,
      supplierId: 'demo_sup_northstar',
    },
    {
      id: 'demo_prod_matcha_tin',
      name: 'Ceremonial Matcha Tin (250g)',
      sku: 'DEMO-COF-004',
      category: 'Beverages',
      description: 'First-harvest stone-ground Uji matcha.',
      costPrice: 19.0,
      sellingPrice: 34.0,
      stockQuantity: 0,
      lowStockThreshold: 8,
      supplierId: 'demo_sup_pacific',
    },
    {
      id: 'demo_prod_ceramic_mug',
      name: 'Matte Stoneware Tumbler (350ml)',
      sku: 'DEMO-MER-005',
      category: 'Merchandise',
      description: 'Insulated ceramic travel tumbler with silicone lid.',
      costPrice: 9.25,
      sellingPrice: 22.0,
      stockQuantity: 28,
      lowStockThreshold: 10,
      supplierId: 'demo_sup_pacific',
    },
  ];

  let createdCount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const supRefs = demoSuppliers.map((s) => doc(db, 'suppliers', s.id));
      const prodRefs = demoProducts.map((p) => doc(db, 'products', p.id));
      const skuRefs = demoProducts.map((p) => doc(db, 'productSkus', normalizeSkuKey(p.sku)));
      const reqRef = doc(db, 'supplyRequests', 'demo_req_001');

      const supSnaps = await Promise.all(supRefs.map((r) => tx.get(r)));
      const prodSnaps = await Promise.all(prodRefs.map((r) => tx.get(r)));
      const skuSnaps = await Promise.all(skuRefs.map((r) => tx.get(r)));
      const reqSnap = await tx.get(reqRef);

      demoSuppliers.forEach((sup, idx) => {
        if (!supSnaps[idx].exists()) {
          tx.set(supRefs[idx], {
            companyName: sup.companyName,
            contactPerson: sup.contactPerson,
            email: sup.email,
            phone: sup.phone,
            address: sup.address,
            status: AccountStatus.ACTIVE,
            isDemo: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdCount += 1;
        }
      });

      demoProducts.forEach((prod, idx) => {
        if (!prodSnaps[idx].exists() && !skuSnaps[idx].exists()) {
          tx.set(prodRefs[idx], {
            name: prod.name,
            sku: prod.sku,
            category: prod.category,
            description: prod.description,
            costPrice: prod.costPrice,
            sellingPrice: prod.sellingPrice,
            stockQuantity: prod.stockQuantity,
            lowStockThreshold: prod.lowStockThreshold,
            totalSold: 0,
            supplierId: prod.supplierId,
            imageUrl: '',
            isArchived: false,
            isDemo: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          tx.set(skuRefs[idx], {
            sku: prod.sku,
            productId: prod.id,
            createdAt: serverTimestamp(),
          });
          const moveRef = doc(collection(db, 'stockMovements'));
          tx.set(moveRef, {
            productId: prod.id,
            productName: prod.name,
            movementType: MovementType.STOCK_IN,
            quantity: prod.stockQuantity,
            previousStock: 0,
            newStock: prod.stockQuantity,
            reason: 'Initial demo catalog stock',
            performedBy: user.uid,
            performedByName: user.fullName.slice(0, 120),
            isDemo: true,
            createdAt: serverTimestamp(),
          });
          createdCount += 1;
        }
      });

      if (!reqSnap.exists()) {
        tx.set(reqRef, {
          supplierId: 'demo_sup_pacific',
          supplierName: 'Pacific Wholesale Supply Co.',
          productId: 'demo_prod_matcha_tin',
          productName: 'Ceremonial Matcha Tin (250g)',
          requestedQuantity: 25,
          status: SupplyRequestStatus.PENDING,
          notes: 'Replenish out-of-stock demo item',
          requestedBy: user.uid,
          isDemo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdCount += 1;
      }

      const logRef = doc(collection(db, 'activityLogs'));
      tx.set(logRef, {
        userId: user.uid,
        userName: user.fullName.slice(0, 120),
        userRole: user.role,
        action: 'DEMO_DATA_SEEDED',
        description: `Seeded ${createdCount} non-destructive demo records (tagged isDemo: true, no historical sales).`,
        timestamp: serverTimestamp(),
      });
    });

    return { createdCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}
