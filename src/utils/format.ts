import { Timestamp } from 'firebase/firestore';

export function formatCurrency(amount: number, symbol = '$'): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value: number): string {
  return (Number.isFinite(value) ? value : 0).toLocaleString('en-US');
}

export function formatDateTime(ts?: Timestamp | Date | null): string {
  if (!ts) return 'Just now';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!date) return 'Just now';
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(ts?: Timestamp | Date | null): string {
  if (!ts) return '—';
  const date = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!date) return '—';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getStockStatus(stockQuantity: number, lowStockThreshold: number): {
  label: 'In Stock' | 'Low Stock' | 'Out of Stock';
  tone: 'emerald' | 'amber' | 'rose';
} {
  if (stockQuantity <= 0) {
    return { label: 'Out of Stock', tone: 'rose' };
  }
  if (stockQuantity <= lowStockThreshold) {
    return { label: 'Low Stock', tone: 'amber' };
  }
  return { label: 'In Stock', tone: 'emerald' };
}
