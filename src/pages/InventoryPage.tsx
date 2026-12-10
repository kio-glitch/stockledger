import React, { useMemo, useState } from 'react';
import { ArrowUpDown, PlusCircle, Search, SlidersHorizontal, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { adjustStock, restockProduct } from '../services/inventoryService';
import { getFriendlyErrorMessage } from '../services/firestoreError';
import { Product, UserRole } from '../types';
import { formatCurrency, formatDateTime, formatNumber, getStockStatus } from '../utils/format';

export function InventoryPage() {
  const { appUser } = useAuth();
  const { products, stockMovements, settings } = useData();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'levels' | 'movements'>('levels');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'In Stock' | 'Low Stock' | 'Out of Stock'>('All');

  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState(10);
  const [restockReason, setRestockReason] = useState('Supplier delivery restock');

  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'subtract' | 'set'>('subtract');
  const [adjustVal, setAdjustVal] = useState(1);
  const [adjustReason, setAdjustReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = appUser?.role === UserRole.ADMINISTRATOR;
  const canRestock = isAdmin || Boolean(appUser?.permissions?.canRestock);
  const canAdjust = isAdmin || Boolean(appUser?.permissions?.canAdjustStock);
  const symbol = settings.currencySymbol || '$';

  const activeProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products
      .filter((p) => !p.isArchived)
      .filter((p) => {
        if (!term) return true;
        return p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term);
      })
      .filter((p) => {
        if (statusFilter === 'All') return true;
        return getStockStatus(p.stockQuantity, p.lowStockThreshold).label === statusFilter;
      });
  }, [products, search, statusFilter]);

  const totalInventoryValuation = useMemo(
    () =>
      activeProducts.reduce(
        (sum, p) => sum + Number(p.stockQuantity || 0) * Number(p.costPrice || 0),
        0
      ),
    [activeProducts]
  );

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || !appUser) return;
    setSubmitting(true);
    try {
      await restockProduct(restockTarget.id, restockQty, restockReason, appUser);
      showToast('Stock replenished', 'success', `Added ${restockQty} units to ${restockTarget.name}.`);
      setRestockTarget(null);
    } catch (err) {
      showToast('Restock failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !appUser) return;
    setSubmitting(true);
    try {
      await adjustStock(adjustTarget.id, adjustMode, adjustVal, adjustReason, appUser);
      showToast('Stock adjusted', 'success', `Updated ${adjustTarget.name} stock balance.`);
      setAdjustTarget(null);
      setAdjustReason('');
    } catch (err) {
      showToast('Adjustment failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('levels')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'levels'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Stock Levels
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'movements'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Movement Ledger ({stockMovements.length})
          </button>
        </div>

        <div className="text-right">
          <p className="text-xs text-slate-500 dark:text-slate-400">Filtered Inventory Value (Cost)</p>
          <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(totalInventoryValuation, symbol)}
          </p>
        </div>
      </div>

      {tab === 'levels' ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product or SKU..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="All">All Statuses</option>
              <option value="In Stock">In Stock</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Threshold</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Inventory Value</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeProducts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                        No inventory records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    activeProducts.map((p) => {
                      const st = getStockStatus(p.stockQuantity, p.lowStockThreshold);
                      const invVal = p.stockQuantity * p.costPrice;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                            {p.name}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {p.sku}
                          </td>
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
                                  : st.tone === 'amber'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {st.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {formatCurrency(invVal, symbol)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              {canRestock && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRestockTarget(p);
                                    setRestockQty(10);
                                    setRestockReason('Manual restock');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <PlusCircle className="h-3.5 w-3.5 text-teal-600" />
                                  Restock
                                </button>
                              )}
                              {canAdjust && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdjustTarget(p);
                                    setAdjustMode('subtract');
                                    setAdjustVal(1);
                                    setAdjustReason('');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" />
                                  Adjust
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Previous</th>
                  <th className="px-4 py-3 text-right">New</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">User</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stockMovements.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  stockMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(m.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {m.productName}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {m.movementType}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(m.quantity)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                        {formatNumber(m.previousStock)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatNumber(m.newStock)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {m.reason}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {m.performedByName || m.performedBy.slice(0, 8)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {restockTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Restock Product</h2>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRestock} className="mt-4 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {restockTarget.name}
                </span>{' '}
                · Current stock: <span className="font-mono font-semibold">{restockTarget.stockQuantity}</span>
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Quantity to Add *
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reason / Reference *
                </label>
                <input
                  type="text"
                  required
                  value={restockReason}
                  onChange={(e) => setRestockReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {submitting ? 'Updating...' : 'Confirm Restock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Stock Adjustment Modal */}
      {adjustTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ArrowUpDown className="h-4 w-4 text-teal-700" />
                <h2 className="font-display text-base font-semibold">Manual Stock Adjustment</h2>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdjust} className="mt-4 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {adjustTarget.name}
                </span>{' '}
                · Current stock: <span className="font-mono font-semibold">{adjustTarget.stockQuantity}</span>
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Adjustment Mode
                </label>
                <select
                  value={adjustMode}
                  onChange={(e) => setAdjustMode(e.target.value as typeof adjustMode)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="subtract">Subtract damaged / lost units</option>
                  <option value="add">Add found / returned units</option>
                  <option value="set">Set exact physical count</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Quantity *
                </label>
                <input
                  type="number"
                  min={adjustMode === 'set' ? 0 : 1}
                  step="1"
                  required
                  value={adjustVal}
                  onChange={(e) => setAdjustVal(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Required Audit Reason *
                </label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Cycle count variance or damaged packaging"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {submitting ? 'Applying...' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
