import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Bell, Boxes, Package, ShoppingCart, Truck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import {
  computeBestSellers,
  computeCategorySalesSeries,
  computeDailyRevenueSeries,
  timestampToDate,
} from '../services/reportService';
import { SupplyRequestStatus, UserRole } from '../types';
import { formatCurrency, formatDateTime, formatNumber, getStockStatus } from '../utils/format';

export function DashboardPage() {
  const { appUser } = useAuth();
  const {
    products,
    sales,
    supplyRequests,
    activityLogs,
    lowStockProducts,
    settings,
    loadingData,
  } = useData();

  const isSupplier = appUser?.role === UserRole.SUPPLIER;
  const isAdmin = appUser?.role === UserRole.ADMINISTRATOR;
  const canViewFinancials = isAdmin || Boolean(appUser?.permissions?.canViewReports);
  const symbol = settings.currencySymbol || '$';

  const activeProducts = useMemo(() => products.filter((p) => !p.isArchived), [products]);

  const kpis = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    let todaySales = 0;
    let monthlyRevenue = 0;

    for (const s of sales) {
      const dt = timestampToDate(s.createdAt);
      if (!dt) continue;
      const amt = Number(s.totalAmount || 0);
      if (dt >= startOfToday) todaySales += amt;
      if (dt >= startOfMonth) monthlyRevenue += amt;
    }

    const totalInventoryValue = activeProducts.reduce(
      (acc, p) => acc + Number(p.stockQuantity || 0) * Number(p.costPrice || 0),
      0
    );
    const outOfStockCount = activeProducts.filter((p) => p.stockQuantity <= 0).length;

    return {
      todaySales,
      monthlyRevenue,
      totalProducts: activeProducts.length,
      totalInventoryValue,
      lowStockCount: lowStockProducts.length,
      outOfStockCount,
      totalTransactions: sales.length,
    };
  }, [sales, activeProducts, lowStockProducts]);

  const dailySeries = useMemo(() => computeDailyRevenueSeries(sales).slice(-14), [sales]);
  const categorySeries = useMemo(
    () => computeCategorySalesSeries(sales, products).slice(0, 8),
    [sales, products]
  );
  const bestSellers = useMemo(
    () => computeBestSellers(sales).sort((a, b) => b.revenueGenerated - a.revenueGenerated).slice(0, 5),
    [sales]
  );

  if (loadingData) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      </div>
    );
  }

  // Supplier-dedicated overview (never exposes sales or internal financial metrics)
  if (isSupplier) {
    const pendingCount = supplyRequests.filter((r) => r.status === SupplyRequestStatus.PENDING).length;
    const activeCount = supplyRequests.filter(
      (r) =>
        r.status === SupplyRequestStatus.APPROVED || r.status === SupplyRequestStatus.PROCESSING
    ).length;
    const completedCount = supplyRequests.filter(
      (r) => r.status === SupplyRequestStatus.COMPLETED
    ).length;

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Assigned Products" value={formatNumber(activeProducts.length)} />
          <KpiCard label="Pending Requests" value={formatNumber(pendingCount)} tone="amber" />
          <KpiCard label="Approved / Processing" value={formatNumber(activeCount)} tone="teal" />
          <KpiCard label="Completed Deliveries" value={formatNumber(completedCount)} tone="emerald" />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Recent Supply Requests
              </h2>
              <Link
                to="/suppliers"
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Open Portal <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {supplyRequests.length === 0 ? (
              <EmptyNotice
                icon={Truck}
                title="No supply requests yet"
                description="Incoming restock requests from store managers will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {supplyRequests.slice(0, 6).map((req) => (
                  <div key={req.id} className="flex items-center justify-between py-3 text-sm">
                    <div className="min-w-0 pr-4">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {req.productName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Qty {req.requestedQuantity} · {formatDateTime(req.createdAt)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {req.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Assigned Products
              </h2>
              <Link
                to="/products"
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                View Catalog <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {activeProducts.length === 0 ? (
              <EmptyNotice
                icon={Package}
                title="No assigned products"
                description="Products linked to your supplier organization will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeProducts.slice(0, 6).map((p) => {
                  const st = getStockStatus(p.stockQuantity, p.lowStockThreshold);
                  return (
                    <div key={p.id} className="flex items-center justify-between py-3 text-sm">
                      <div className="min-w-0 pr-4">
                        <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                          {p.name}
                        </p>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {p.sku} · {p.category}
                        </p>
                      </div>
                      <div className="text-right font-mono text-xs tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {p.stockQuantity} units
                        </p>
                        <p
                          className={
                            st.tone === 'rose'
                              ? 'text-rose-600 dark:text-rose-400'
                              : st.tone === 'amber'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {st.label}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label={canViewFinancials ? "Today's Sales" : 'Your Sales Today'}
          value={formatCurrency(kpis.todaySales, symbol)}
          subtext={`${formatNumber(kpis.totalTransactions)} total orders`}
        />
        <KpiCard
          label={canViewFinancials ? 'Monthly Revenue' : 'Your Monthly Volume'}
          value={formatCurrency(kpis.monthlyRevenue, symbol)}
          subtext="Current calendar month"
          tone="teal"
        />
        <KpiCard
          label="Total Inventory Value"
          value={formatCurrency(kpis.totalInventoryValue, symbol)}
          subtext={`${formatNumber(kpis.totalProducts)} active SKUs`}
        />
        <KpiCard
          label="Stock Alerts"
          value={`${formatNumber(kpis.lowStockCount)} Low · ${formatNumber(kpis.outOfStockCount)} Out`}
          subtext="At or below threshold"
          tone={kpis.outOfStockCount > 0 ? 'rose' : kpis.lowStockCount > 0 ? 'amber' : 'emerald'}
        />
      </div>

      {/* Quick Actions Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {activeProducts.length === 0
            ? 'Catalog is empty. Add your first product or load demo catalog items in Settings.'
            : `Monitoring ${formatNumber(activeProducts.length)} active products across live inventory.`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {(isAdmin || appUser?.permissions?.canProcessSales) && (
            <Link
              to="/pos"
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Open POS Register
            </Link>
          )}
          <Link
            to="/inventory"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Boxes className="h-3.5 w-3.5" />
            Manage Inventory
          </Link>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Revenue Over Time
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily completed sales (last 14 active days)
              </p>
            </div>
            {canViewFinancials && (
              <Link
                to="/reports"
                className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Full Report
              </Link>
            )}
          </div>
          {dailySeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Complete a Point of Sale transaction to populate revenue trends.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0f766e" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#0f766e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip
                    formatter={(value) => [formatCurrency(Number(value ?? 0), symbol), 'Revenue']}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#0f766e"
                    strokeWidth={2}
                    fill="url(#revGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Sales by Category
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Revenue distribution across product categories
              </p>
            </div>
          </div>
          {categorySeries.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              No category sales recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categorySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip
                    formatter={(value) => [formatCurrency(Number(value ?? 0), symbol), 'Revenue']}
                  />
                  <Bar dataKey="revenue" fill="#0d9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Bottom 3-Column Operational Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Best-Selling Products */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Best-Selling Products
            </h2>
            {canViewFinancials && (
              <Link
                to="/reports"
                className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Leaderboard
              </Link>
            )}
          </div>
          {bestSellers.length === 0 ? (
            <EmptyNotice
              icon={Package}
              title="No sales rankings yet"
              description="Top-selling SKUs will rank automatically after sales are processed."
            />
          ) : (
            <div className="space-y-3.5">
              {bestSellers.map((item, idx) => (
                <div key={item.productId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100 pr-2">
                      {idx + 1}. {item.productName}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                      {formatCurrency(item.revenueGenerated, symbol)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{formatNumber(item.quantitySold)} units sold</span>
                    <span className="font-mono tabular-nums">{item.revenueSharePct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full bg-teal-600"
                      style={{ width: `${Math.min(100, item.revenueSharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Transactions */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Transactions
            </h2>
            <Link
              to="/sales"
              className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              View All
            </Link>
          </div>
          {sales.length === 0 ? (
            <EmptyNotice
              icon={ShoppingCart}
              title="No transactions yet"
              description="Processed POS invoices appear here in real time."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sales.slice(0, 5).map((sale) => (
                <div key={sale.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0 pr-3">
                    <p className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {sale.invoiceNumber}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {sale.paymentMethod} · {formatDateTime(sale.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                    {formatCurrency(sale.totalAmount, symbol)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Low-Stock Alerts & Recent Activity */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Low-Stock Alerts
            </h2>
            <Link
              to="/alerts"
              className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              View Alerts
            </Link>
          </div>
          {lowStockProducts.length === 0 ? (
            <EmptyNotice
              icon={Bell}
              title="All stock levels healthy"
              description="No active products are currently below their low-stock threshold."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lowStockProducts.slice(0, 5).map((p) => {
                const st = getStockStatus(p.stockQuantity, p.lowStockThreshold);
                return (
                  <div key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div className="min-w-0 pr-3">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {p.name}
                      </p>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {p.sku} · Threshold {p.lowStockThreshold}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        st.tone === 'rose'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {p.stockQuantity} left
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Activity Log Strip */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Recent Activity
          </h2>
          <Link
            to="/activity"
            className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
          >
            Audit Trail
          </Link>
        </div>
        {activityLogs.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No recorded activity events yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activityLogs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm text-slate-900 dark:text-slate-100">{log.description}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {log.userName} ({log.userRole}) · {log.action}
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                  {formatDateTime(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  subtext,
  tone = 'default',
}: {
  label: string;
  value: string;
  subtext?: string;
  tone?: 'default' | 'teal' | 'emerald' | 'amber' | 'rose';
}) {
  const valueTone =
    tone === 'teal'
      ? 'text-teal-700 dark:text-teal-400'
      : tone === 'emerald'
        ? 'text-emerald-700 dark:text-emerald-400'
        : tone === 'amber'
          ? 'text-amber-700 dark:text-amber-400'
          : tone === 'rose'
            ? 'text-rose-700 dark:text-rose-400'
            : 'text-slate-900 dark:text-white';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums ${valueTone}`}>
        {value}
      </p>
      {subtext && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtext}</p>}
    </div>
  );
}

function EmptyNotice({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <Icon className="h-8 w-8 text-slate-300 dark:text-slate-700" />
      <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">{description}</p>
    </div>
  );
}
