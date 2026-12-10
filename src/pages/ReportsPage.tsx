import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import {
  computeBestSellers,
  computeDailyRevenueSeries,
  computePaymentMethodBreakdown,
  computeSalesSummary,
  downloadCsv,
  filterSalesByDateRange,
} from '../services/reportService';
import { formatCurrency, formatNumber } from '../utils/format';

type PresetRange = 'today' | '7d' | 'month' | 'all' | 'custom';

export function ReportsPage() {
  const { sales, settings } = useData();
  const [preset, setPreset] = useState<PresetRange>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [rankBy, setRankBy] = useState<'revenue' | 'quantity'>('revenue');

  const symbol = settings.currencySymbol || '$';

  const { startDate, endDate } = useMemo(() => {
    const now = new Date();
    if (preset === 'today') {
      return {
        startDate: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
        endDate: now,
      };
    }
    if (preset === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      start.setHours(0, 0, 0, 0);
      return { startDate: start, endDate: now };
    }
    if (preset === 'month') {
      return {
        startDate: new Date(now.getFullYear(), now.getMonth(), 1),
        endDate: now,
      };
    }
    if (preset === 'custom') {
      return {
        startDate: customStart ? new Date(`${customStart}T00:00:00`) : null,
        endDate: customEnd ? new Date(`${customEnd}T23:59:59`) : null,
      };
    }
    return { startDate: null, endDate: null };
  }, [preset, customStart, customEnd]);

  const filteredSales = useMemo(
    () => filterSalesByDateRange(sales, startDate, endDate),
    [sales, startDate, endDate]
  );

  const summary = useMemo(() => computeSalesSummary(filteredSales), [filteredSales]);
  const dailySeries = useMemo(() => computeDailyRevenueSeries(filteredSales), [filteredSales]);
  const paymentBreakdown = useMemo(
    () => computePaymentMethodBreakdown(filteredSales),
    [filteredSales]
  );
  const bestSellers = useMemo(() => {
    const list = computeBestSellers(filteredSales);
    return list.sort((a, b) =>
      rankBy === 'revenue'
        ? b.revenueGenerated - a.revenueGenerated
        : b.quantitySold - a.quantitySold
    );
  }, [filteredSales, rankBy]);

  const handleExportReport = () => {
    const headers = ['SKU', 'Product Name', 'Units Sold', 'Revenue Generated', 'Revenue Share %'];
    const rows = bestSellers.map((b) => [
      b.sku,
      b.productName,
      b.quantitySold,
      b.revenueGenerated.toFixed(2),
      `${b.revenueSharePct}%`,
    ]);
    downloadCsv(`sales-report-${preset}-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                ['today', 'Today'],
                ['7d', 'Last 7 Days'],
                ['month', 'This Month'],
                ['all', 'All Time'],
                ['custom', 'Custom'],
              ] as Array<[PresetRange, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  preset === key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleExportReport}
          disabled={bestSellers.length === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          Export Report CSV
        </button>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <MetricBox label="Total Revenue" value={formatCurrency(summary.totalRevenue, symbol)} />
        <MetricBox
          label="Estimated Profit"
          value={formatCurrency(summary.estimatedProfit, symbol)}
          highlight
        />
        <MetricBox label="Total Orders" value={formatNumber(summary.totalOrders)} />
        <MetricBox label="Units Sold" value={formatNumber(summary.totalUnitsSold)} />
        <MetricBox label="Avg. Order Value" value={formatCurrency(summary.averageOrderValue, symbol)} />
      </div>

      {/* Revenue & Profit Chart + Payment Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Revenue &amp; Profit Trend
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Calculated using immutable price and cost snapshots captured at checkout
          </p>
          {dailySeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              No sales data in selected date range.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip
                    formatter={(value, name) => [
                      formatCurrency(Number(value ?? 0), symbol),
                      name === 'revenue' ? 'Revenue' : 'Est. Profit',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#0f766e"
                    fill="#0f766e"
                    fillOpacity={0.15}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="profit"
                    stroke="#16a34a"
                    fill="#16a34a"
                    fillOpacity={0.1}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Payment Method Summary
          </h2>
          <p className="mb-4 text-xs text-slate-500">Breakdown for selected period</p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paymentBreakdown.map((entry) => (
              <div key={entry.method} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{entry.method}</p>
                  <p className="font-mono text-xs text-slate-500">
                    {formatNumber(entry.count)} orders
                  </p>
                </div>
                <span className="font-mono font-semibold tabular-nums">
                  {formatCurrency(entry.total, symbol)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Best Sellers Leaderboard */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Best-Selling Products Leaderboard
            </h2>
            <p className="text-xs text-slate-500">
              Ranked by total units sold or total revenue generated
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setRankBy('revenue')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                rankBy === 'revenue'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              By Revenue
            </button>
            <button
              type="button"
              onClick={() => setRankBy('quantity')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                rankBy === 'quantity'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              By Quantity
            </button>
          </div>
        </div>

        {bestSellers.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No products sold in the selected timeframe.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">Rank</th>
                  <th className="py-2.5 pr-4">Product</th>
                  <th className="py-2.5 pr-4">SKU</th>
                  <th className="py-2.5 pr-4 text-right">Units Sold</th>
                  <th className="py-2.5 pr-4 text-right">Revenue</th>
                  <th className="py-2.5 w-48">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bestSellers.map((row, idx) => {
                  const pct = rankBy === 'revenue' ? row.revenueSharePct : row.quantitySharePct;
                  return (
                    <tr key={row.productId}>
                      <td className="py-3 pr-4 font-mono text-xs font-bold text-slate-500">
                        #{idx + 1}
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                        {row.productName}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-500">{row.sku}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">
                        {formatNumber(row.quantitySold)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(row.revenueGenerated, symbol)}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full bg-teal-600"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-500">
                            {pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function MetricBox({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p
        className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
          highlight ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-white'
        }`}
      >
        {value}
      </p>
    </div>
  );
}
