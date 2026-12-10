import React, { useMemo, useState } from 'react';
import { Download, Eye, Printer, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { downloadCsv, timestampToDate } from '../services/reportService';
import { PaymentMethod, Sale, UserRole } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';

export function SalesHistoryPage() {
  const { appUser } = useAuth();
  const { sales, settings } = useData();

  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<string>('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  const isAdmin = appUser?.role === UserRole.ADMINISTRATOR;
  const canSeeProfit = isAdmin || Boolean(appUser?.permissions?.canViewReports);
  const symbol = settings.currencySymbol || '$';

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const start = startDate ? new Date(`${startDate}T00:00:00`) : null;
    const end = endDate ? new Date(`${endDate}T23:59:59`) : null;

    return sales.filter((s) => {
      if (paymentFilter !== 'All' && s.paymentMethod !== paymentFilter) return false;
      const dt = timestampToDate(s.createdAt);
      if (start && (!dt || dt < start)) return false;
      if (end && (!dt || dt > end)) return false;
      if (!term) return true;
      return (
        s.invoiceNumber.toLowerCase().includes(term) ||
        (s.customerName || '').toLowerCase().includes(term) ||
        (s.processedByName || '').toLowerCase().includes(term)
      );
    });
  }, [sales, search, paymentFilter, startDate, endDate]);

  const handleExport = () => {
    const headers = [
      'Invoice Number',
      'Date',
      'Customer',
      'Payment Method',
      'Items Count',
      'Total Amount',
      ...(canSeeProfit ? ['Estimated Profit'] : []),
      'Processed By',
    ];
    const rows = filtered.map((s) => [
      s.invoiceNumber,
      formatDateTime(s.createdAt),
      s.customerName || 'Walk-in',
      s.paymentMethod,
      s.items.reduce((sum, i) => sum + i.quantity, 0),
      s.totalAmount.toFixed(2),
      ...(canSeeProfit ? [s.estimatedProfit.toFixed(2)] : []),
      s.processedByName || s.processedBy,
    ]);
    downloadCsv(`sales-history-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Invoice #, customer, cashier..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="All">All Payment Methods</option>
            {Object.values(PaymentMethod).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            aria-label="Start date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            aria-label="End date"
          />
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Items</th>
                <th className="px-4 py-3 text-right">Total</th>
                {canSeeProfit && <th className="px-4 py-3 text-right">Est. Profit</th>}
                <th className="px-4 py-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={canSeeProfit ? 8 : 7}
                    className="px-4 py-12 text-center text-sm text-slate-500"
                  >
                    No sales transactions match the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {sale.invoiceNumber}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(sale.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {sale.customerName || 'Walk-in Customer'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {sale.paymentMethod}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {sale.items.reduce((sum, i) => sum + i.quantity, 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(sale.totalAmount, symbol)}
                    </td>
                    {canSeeProfit && (
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(sale.estimatedProfit, symbol)}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedSale(sale)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invoice Details & Print Modal */}
      {selectedSale && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="no-print flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">
                Invoice {selectedSale.invoiceNumber}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div className="text-center">
                <p className="font-display text-base font-bold">{settings.storeName}</p>
                {settings.storeAddress && (
                  <p className="text-xs text-slate-500">{settings.storeAddress}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 border-y border-slate-100 py-3 text-xs dark:border-slate-800">
                <div>
                  <span className="text-slate-500">Date: </span>
                  <span className="font-mono">{formatDateTime(selectedSale.createdAt)}</span>
                </div>
                <div>
                  <span className="text-slate-500">Payment: </span>
                  <span className="font-medium">{selectedSale.paymentMethod}</span>
                </div>
                <div>
                  <span className="text-slate-500">Customer: </span>
                  <span>{selectedSale.customerName || 'Walk-in'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Cashier: </span>
                  <span>{selectedSale.processedByName || selectedSale.processedBy}</span>
                </div>
              </div>

              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="py-2 text-left">Item</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Unit Price</th>
                    <th className="py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedSale.items.map((item) => (
                    <tr key={item.productId}>
                      <td className="py-2">
                        <p className="font-medium">{item.productName}</p>
                        <p className="font-mono text-[11px] text-slate-400">{item.sku}</p>
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">{item.quantity}</td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatCurrency(item.unitPrice, symbol)}
                      </td>
                      <td className="py-2 text-right font-mono font-medium tabular-nums">
                        {formatCurrency(item.subtotal, symbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold dark:border-slate-800">
                <span>Total Amount</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(selectedSale.totalAmount, symbol)}
                </span>
              </div>
            </div>

            <div className="no-print mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
