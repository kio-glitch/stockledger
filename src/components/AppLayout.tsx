import React, { useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useTheme } from '../contexts/ThemeContext';
import { UserRole } from '../types';
import { useToast } from '../contexts/ToastContext';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

export function AppLayout() {
  const { appUser, logout } = useAuth();
  const { unreadAlertsCount, lowStockProducts, settings } = useData();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');

  const isAdmin = appUser?.role === UserRole.ADMINISTRATOR;
  const isWorker = appUser?.role === UserRole.WORKER;
  const isSupplier = appUser?.role === UserRole.SUPPLIER;
  const perms = appUser?.permissions;

  const navItems: NavItem[] = useMemo(
    () => [
      {
        to: '/dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        visible: true,
      },
      {
        to: '/pos',
        label: 'Point of Sale',
        icon: ShoppingCart,
        visible: isAdmin || (isWorker && Boolean(perms?.canProcessSales)),
      },
      {
        to: '/products',
        label: 'Products',
        icon: Package,
        visible: isAdmin || isWorker || isSupplier,
      },
      {
        to: '/inventory',
        label: 'Inventory',
        icon: Boxes,
        visible: isAdmin || isWorker,
      },
      {
        to: '/sales',
        label: 'Sales History',
        icon: History,
        visible: isAdmin || isWorker,
      },
      {
        to: '/reports',
        label: 'Reports',
        icon: BarChart3,
        visible: isAdmin || (isWorker && Boolean(perms?.canViewReports)),
      },
      {
        to: '/alerts',
        label: 'Low-Stock Alerts',
        icon: Bell,
        visible: isAdmin || isWorker,
      },
      {
        to: '/suppliers',
        label: isSupplier ? 'Supply Portal' : 'Suppliers',
        icon: Truck,
        visible:
          isAdmin ||
          isSupplier ||
          (isWorker && (Boolean(perms?.canManageSuppliers) || Boolean(perms?.canRestock))),
      },
      {
        to: '/accounts',
        label: 'Accounts',
        icon: Users,
        visible: isAdmin,
      },
      {
        to: '/activity',
        label: 'Activity Logs',
        icon: Activity,
        visible: true,
      },
      {
        to: '/settings',
        label: 'Settings',
        icon: Settings,
        visible: isAdmin || isWorker || isSupplier,
      },
    ],
    [isAdmin, isWorker, isSupplier, perms]
  );

  const visibleNav = navItems.filter((item) => item.visible);

  const currentPageTitle = useMemo(() => {
    const match = visibleNav.find((n) => location.pathname.startsWith(n.to));
    return match?.label || 'Workspace';
  }, [visibleNav, location.pathname]);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const term = quickSearch.trim();
    if (!term) return;
    if (isSupplier) {
      navigate(`/products?q=${encodeURIComponent(term)}`);
    } else {
      navigate(`/products?q=${encodeURIComponent(term)}`);
    }
    setQuickSearch('');
  };

  const handleLogout = async () => {
    try {
      await logout();
      showToast('Signed out', 'info');
    } catch {
      showToast('Sign out failed', 'error');
    }
  };

  const renderNavLinks = (onClickItem?: () => void) => (
    <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main navigation">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        const showAlertCount = item.to === '/alerts' && lowStockProducts.length > 0;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onClickItem}
            className={({ isActive }) =>
              `flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
              }`
            }
            title={collapsed ? item.label : undefined}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </span>
            {!collapsed && showAlertCount && (
              <span className="font-mono text-xs tabular-nums opacity-85">
                {lowStockProducts.length}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col border-r border-slate-200 bg-white transition-all duration-200 dark:border-slate-800 dark:bg-slate-900 ${
          collapsed ? 'w-[72px]' : 'w-[250px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          {!collapsed && (
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {settings.storeName || 'StockLedger'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavLinks()}

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          {!collapsed && appUser && (
            <div className="mb-2 px-2">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {appUser.fullName}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {appUser.role}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-rose-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
            title="Sign Out"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <span className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                {settings.storeName || 'StockLedger'}
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(() => setMobileOpen(false))}
            <div className="border-t border-slate-200 p-3 dark:border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              {currentPageTitle}
            </h1>
          </div>

          <form
            onSubmit={handleGlobalSearch}
            className="hidden md:flex flex-1 max-w-md items-center"
          >
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search products or SKUs..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-teal-500 dark:focus:bg-slate-900"
              />
            </div>
          </form>

          <div className="flex items-center gap-2 shrink-0">
            {!isSupplier && (
              <button
                type="button"
                onClick={() => navigate('/alerts')}
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label={`Low stock alerts (${unreadAlertsCount} unread)`}
                title="Low-Stock Alerts"
              >
                <Bell className="h-5 w-5" />
                {unreadAlertsCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                    {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="Toggle light or dark mode"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            <div className="hidden sm:flex items-center gap-2.5 border-l border-slate-200 pl-3 dark:border-slate-800">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-xs font-semibold text-white">
                {(appUser?.fullName || 'U').slice(0, 2).toUpperCase()}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[140px] truncate">
                  {appUser?.fullName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appUser?.role}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-[1380px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
