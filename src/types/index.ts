import { Timestamp } from 'firebase/firestore';

export enum UserRole {
  ADMINISTRATOR = 'Administrator',
  WORKER = 'Worker',
  SUPPLIER = 'Supplier',
}

export enum AccountStatus {
  ACTIVE = 'Active',
  INACTIVE = 'Inactive',
}

export enum PaymentMethod {
  CASH = 'Cash',
  GCASH = 'GCash',
  CARD = 'Card',
  BANK_TRANSFER = 'Bank Transfer',
}

export enum MovementType {
  STOCK_IN = 'Stock In',
  STOCK_OUT = 'Stock Out',
  SALE = 'Sale',
  ADJUSTMENT = 'Adjustment',
  RETURN = 'Return',
}

export enum SupplyRequestStatus {
  PENDING = 'Pending',
  APPROVED = 'Approved',
  PROCESSING = 'Processing',
  COMPLETED = 'Completed',
  REJECTED = 'Rejected',
}

export interface UserPermissions {
  canProcessSales: boolean;
  canRestock: boolean;
  canAdjustStock: boolean;
  canManageProducts: boolean;
  canViewReports: boolean;
  canManageSuppliers: boolean;
  canUpdateSupplyRequests: boolean;
}

export const DEFAULT_ADMIN_PERMISSIONS: UserPermissions = {
  canProcessSales: true,
  canRestock: true,
  canAdjustStock: true,
  canManageProducts: true,
  canViewReports: true,
  canManageSuppliers: true,
  canUpdateSupplyRequests: true,
};

export const DEFAULT_WORKER_PERMISSIONS: UserPermissions = {
  canProcessSales: true,
  canRestock: true,
  canAdjustStock: false,
  canManageProducts: false,
  canViewReports: false,
  canManageSuppliers: false,
  canUpdateSupplyRequests: false,
};

export const DEFAULT_SUPPLIER_PERMISSIONS: UserPermissions = {
  canProcessSales: false,
  canRestock: false,
  canAdjustStock: false,
  canManageProducts: false,
  canViewReports: false,
  canManageSuppliers: false,
  canUpdateSupplyRequests: true,
};

export interface AppUser {
  uid: string;
  fullName: string;
  email: string;
  role: UserRole;
  permissions: UserPermissions;
  supplierId?: string;
  status: AccountStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  lastLoginAt?: Timestamp | null;
}

export interface UserInvite {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  permissions: UserPermissions;
  supplierId?: string;
  status: AccountStatus;
  claimed: boolean;
  claimedBy?: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AdminStats {
  activeAdminCount: number;
  bootstrapCompleted: boolean;
  updatedAt?: Timestamp | null;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  description?: string;
  costPrice: number;
  sellingPrice: number;
  stockQuantity: number;
  lowStockThreshold: number;
  totalSold: number;
  supplierId?: string;
  imageUrl?: string;
  isArchived: boolean;
  isDemo?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SaleItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  subtotal: number;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  items: SaleItem[];
  totalAmount: number;
  totalCost: number;
  estimatedProfit: number;
  paymentMethod: PaymentMethod;
  customerName?: string;
  processedBy: string;
  processedByName?: string;
  createdAt?: Timestamp | null;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  movementType: MovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  performedBy: string;
  performedByName?: string;
  isDemo?: boolean;
  createdAt?: Timestamp | null;
}

export interface Supplier {
  id: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone?: string;
  address?: string;
  status: AccountStatus;
  isDemo?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SupplyRequest {
  id: string;
  supplierId: string;
  supplierName?: string;
  productId: string;
  productName: string;
  requestedQuantity: number;
  approvedQuantity?: number;
  receivedQuantity?: number;
  status: SupplyRequestStatus;
  notes?: string;
  requestedBy: string;
  receivedBy?: string;
  receivedAt?: Timestamp | null;
  isDemo?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ActivityLog {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  description: string;
  targetId?: string;
  timestamp?: Timestamp | null;
}

export interface SystemSettings {
  storeName: string;
  contactEmail?: string;
  contactPhone?: string;
  storeAddress?: string;
  currency: string;
  currencySymbol: string;
  defaultLowStockThreshold: number;
  receiptHeader?: string;
  receiptFooter?: string;
  taxRate?: number;
  updatedAt?: Timestamp | null;
  updatedBy?: string;
}

export interface NotificationReadState {
  uid: string;
  lastReadAt?: Timestamp | null;
  dismissedProductIds?: string[];
  updatedAt?: Timestamp | null;
}
