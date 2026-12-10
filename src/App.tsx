import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppLayout } from './components/AppLayout';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { AccountStatus, UserRole } from './types';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProductsPage } from './pages/ProductsPage';
import { InventoryPage } from './pages/InventoryPage';
import { PosPage } from './pages/PosPage';
import { SalesHistoryPage } from './pages/SalesHistoryPage';
import { ReportsPage } from './pages/ReportsPage';
import { AlertsPage } from './pages/AlertsPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { AccountsPage } from './pages/AccountsPage';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { SettingsPage } from './pages/SettingsPage';

function PublicLoginGate() {
  const { authReady, loadingProfile, firebaseUser, appUser, emailUnverified } = useAuth();

  if (!authReady || loadingProfile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />
      </div>
    );
  }

  if (firebaseUser && !emailUnverified && appUser && appUser.status === AccountStatus.ACTIVE) {
    return <Navigate to="/dashboard" replace />;
  }

  return <LoginPage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <DataProvider>
              <BrowserRouter>
                <Routes>
                  <Route path="/login" element={<PublicLoginGate />} />

                  <Route
                    element={
                      <ProtectedRoute>
                        <AppLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route path="/dashboard" element={<DashboardPage />} />

                    <Route
                      path="/pos"
                      element={
                        <ProtectedRoute
                          allowedRoles={[UserRole.ADMINISTRATOR, UserRole.WORKER]}
                          requiredPermission="canProcessSales"
                        >
                          <PosPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route path="/products" element={<ProductsPage />} />

                    <Route
                      path="/inventory"
                      element={
                        <ProtectedRoute allowedRoles={[UserRole.ADMINISTRATOR, UserRole.WORKER]}>
                          <InventoryPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/sales"
                      element={
                        <ProtectedRoute allowedRoles={[UserRole.ADMINISTRATOR, UserRole.WORKER]}>
                          <SalesHistoryPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/reports"
                      element={
                        <ProtectedRoute
                          allowedRoles={[UserRole.ADMINISTRATOR, UserRole.WORKER]}
                          requiredPermission="canViewReports"
                        >
                          <ReportsPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route
                      path="/alerts"
                      element={
                        <ProtectedRoute allowedRoles={[UserRole.ADMINISTRATOR, UserRole.WORKER]}>
                          <AlertsPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route path="/suppliers" element={<SuppliersPage />} />

                    <Route
                      path="/accounts"
                      element={
                        <ProtectedRoute allowedRoles={[UserRole.ADMINISTRATOR]}>
                          <AccountsPage />
                        </ProtectedRoute>
                      }
                    />

                    <Route path="/activity" element={<ActivityLogsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </BrowserRouter>
            </DataProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
