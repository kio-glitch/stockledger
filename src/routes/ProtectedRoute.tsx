import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AccountStatus, UserPermissions, UserRole } from '../types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  requiredPermission?: keyof UserPermissions;
}

export function ProtectedRoute({
  children,
  allowedRoles,
  requiredPermission,
}: ProtectedRouteProps) {
  const { authReady, loadingProfile, firebaseUser, appUser, emailUnverified } = useAuth();

  if (!authReady || loadingProfile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />
      </div>
    );
  }

  if (!firebaseUser || emailUnverified || !appUser || appUser.status !== AccountStatus.ACTIVE) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(appUser.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (
    requiredPermission &&
    appUser.role !== UserRole.ADMINISTRATOR &&
    !appUser.permissions?.[requiredPermission]
  ) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
