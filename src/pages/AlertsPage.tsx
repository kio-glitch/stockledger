import React, { useState } from 'react';
import { Bell, CheckCheck, PlusCircle, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { restockProduct } from '../services/inventoryService';
import { getFriendlyErrorMessage } from '../services/firestoreError';
import { Product, UserRole } from '../types';
import { formatNumber, getStockStatus } from '../utils/format';

export function AlertsPage() {
  const { appUser } = useAuth();
  const { lowStockProducts, unreadAlertsCount, dismissedAlertIds, markAllAlertsRead } = useData();
  const { showToast } = useToast();

  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [qty, setQty] = useState(15);
  const [reason, setReason] = useState('Low-stock alert replenishment');
  const [busy, setBusy] = useState(false);

  const canRestock =
    appUser?.role === UserRole.ADMINISTRATOR || Boolean(appUser?.permissions?.canRestock);

  const handleMarkRead = async () => {
    try {
      await markAllAlertsRead();
      showToast('Alerts marked as read', 'success');
    } catch (err) {
      showToast('Failed to update alert state', 'error', getFriendlyErrorMessage(err));
    }
  };

  const handleQuickRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || !appUser) return;
    setBusy(true);
    try {
      await restockProduct(restockTarget.id, qty, reason, appUser);
      showToast('Quick restock completed', 'success', `Added ${qty} units to ${restockTarget.name}.`);
      setRestockTarget(null);
    } catch (err) {
      showToast('Restock failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Active Low-Stock &amp; Out-of-Stock Alerts
          </h2>
          <p className="text-xs text-slate-500">
            {formatNumber(lowStockProducts.length)} item(s) at or below threshold ·{' '}
            {formatNumber(unreadAlertsCount)} unread
          </p>
        </div>

        <button
          type="button"
          disabled={unreadAlertsCount === 0}
          onClick={handleMarkRead}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <CheckCheck className="h-4 w-4 text-teal-700" />
          Mark Notifications Read
        </button>
      </div>

      {lowStockProducts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <Bell className="h-8 w-8 text-slate-300 dark:text-slate-700" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            No active low-stock alerts
          </p>
          <p className="mt-1 text-xs text-slate-500">
            All active products are currently stocked above their configured thresholds.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3 text-right">Current Stock</th>
                <th className="px-4 py-3 text-right">Threshold</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Read State</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {lowStockProducts.map((p) => {
                const st = getStockStatus(p.stockQuantity, p.lowStockThreshold);
                const isRead = dismissedAlertIds.includes(p.id);
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {p.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.sku}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                      {formatNumber(p.stockQuantity)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                      {formatNumber(p.lowStockThreshold)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold ${
                          st.tone === 'rose'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {isRead ? 'Read' : 'Unread'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canRestock && (
                        <button
                          type="button"
                          onClick={() => {
                            setRestockTarget(p);
                            setQty(Math.max(10, p.lowStockThreshold * 2 - p.stockQuantity));
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Quick Restock
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {restockTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Quick Restock</h2>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleQuickRestock} className="mt-4 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Replenish <span className="font-semibold text-slate-900 dark:text-white">{restockTarget.name}</span>{' '}
                (currently {restockTarget.stockQuantity} units)
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Units to Add
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={qty}
                  onChange={(e) => setQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Confirm Restock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
