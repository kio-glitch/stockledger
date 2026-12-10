import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc, Unsubscribe } from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  AccountStatus,
  ActivityLog,
  NotificationReadState,
  Product,
  Sale,
  StockMovement,
  Supplier,
  SupplyRequest,
  SystemSettings,
  UserRole,
} from '../types';
import { useAuth } from './AuthContext';
import { subscribeProducts } from '../services/productService';
import { subscribeSales } from '../services/salesService';
import { subscribeStockMovements } from '../services/inventoryService';
import { subscribeSuppliers, subscribeSupplyRequests } from '../services/supplierService';
import { subscribeActivityLogs } from '../services/activityLogService';
import { DEFAULT_SETTINGS, subscribeSystemSettings } from '../services/reportService';
import { handleFirestoreError, OperationType } from '../services/firestoreError';

interface DataContextValue {
  products: Product[];
  sales: Sale[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  supplyRequests: SupplyRequest[];
  activityLogs: ActivityLog[];
  settings: SystemSettings;
  lowStockProducts: Product[];
  unreadAlertsCount: number;
  dismissedAlertIds: string[];
  loadingData: boolean;
  dataError: string | null;
  markAllAlertsRead: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser, appUser } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplyRequests, setSupplyRequests] = useState<SupplyRequest[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [readState, setReadState] = useState<NotificationReadState | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const canSubscribe = Boolean(
    authReady &&
      firebaseUser &&
      firebaseUser.emailVerified &&
      appUser &&
      appUser.status === AccountStatus.ACTIVE
  );

  useEffect(() => {
    if (!canSubscribe || !appUser) {
      setProducts([]);
      setSales([]);
      setStockMovements([]);
      setSuppliers([]);
      setSupplyRequests([]);
      setActivityLogs([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setDataError(null);
    const unsubs: Unsubscribe[] = [];
    const onErr = (err: Error) => {
      setDataError(err.message);
      setLoadingData(false);
    };

    unsubs.push(
      subscribeSystemSettings((s) => setSettings(s), onErr),
      subscribeProducts(
        appUser,
        (list) => {
          setProducts(list);
          setLoadingData(false);
        },
        onErr
      ),
      subscribeSuppliers(appUser, setSuppliers, onErr),
      subscribeSupplyRequests(appUser, setSupplyRequests, onErr),
      subscribeActivityLogs(appUser, setActivityLogs, onErr)
    );

    if (appUser.role !== UserRole.SUPPLIER) {
      unsubs.push(
        subscribeSales(appUser, setSales, onErr),
        subscribeStockMovements(setStockMovements, onErr)
      );
    }

    const readPath = `notificationReads/${appUser.uid}`;
    unsubs.push(
      onSnapshot(
        doc(db, 'notificationReads', appUser.uid),
        (snap) => {
          setReadState(snap.exists() ? (snap.data() as NotificationReadState) : null);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, readPath);
          } catch (wrapped) {
            if (wrapped instanceof Error) onErr(wrapped);
          }
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [canSubscribe, appUser]);

  const lowStockProducts = useMemo(() => {
    return products.filter(
      (p) => !p.isArchived && p.stockQuantity <= p.lowStockThreshold
    );
  }, [products]);

  const dismissedAlertIds = useMemo(
    () => readState?.dismissedProductIds || [],
    [readState]
  );

  const unreadAlertsCount = useMemo(() => {
    if (appUser?.role === UserRole.SUPPLIER) return 0;
    return lowStockProducts.filter((p) => !dismissedAlertIds.includes(p.id)).length;
  }, [lowStockProducts, dismissedAlertIds, appUser?.role]);

  const markAllAlertsRead = async () => {
    if (!appUser) return;
    const ids = lowStockProducts.slice(0, 200).map((p) => p.id);
    try {
      await setDoc(
        doc(db, 'notificationReads', appUser.uid),
        {
          uid: appUser.uid,
          lastReadAt: serverTimestamp(),
          dismissedProductIds: ids,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `notificationReads/${appUser.uid}`);
    }
  };

  return (
    <DataContext.Provider
      value={{
        products,
        sales,
        stockMovements,
        suppliers,
        supplyRequests,
        activityLogs,
        settings,
        lowStockProducts,
        unreadAlertsCount,
        dismissedAlertIds,
        loadingData,
        dataError,
        markAllAlertsRead,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
