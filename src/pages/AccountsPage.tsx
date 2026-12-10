import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Edit2,
  KeyRound,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  createManagedAccount,
  deleteInvite,
  sendUserPasswordReset,
  subscribeUserInvites,
  subscribeUsers,
  updateManagedAccount,
} from '../services/userService';
import { getFriendlyErrorMessage } from '../services/firestoreError';
import {
  AccountStatus,
  AppUser,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_SUPPLIER_PERMISSIONS,
  DEFAULT_WORKER_PERMISSIONS,
  UserInvite,
  UserPermissions,
  UserRole,
} from '../types';
import { formatDateTime } from '../utils/format';

const PERMISSION_LABELS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: 'canProcessSales', label: 'Process POS Sales' },
  { key: 'canRestock', label: 'Restock Inventory & Receive Supplies' },
  { key: 'canAdjustStock', label: 'Manual Stock Adjustments' },
  { key: 'canManageProducts', label: 'Create & Edit Products' },
  { key: 'canViewReports', label: 'View Financial Reports & All Sales' },
  { key: 'canManageSuppliers', label: 'Manage Suppliers' },
  { key: 'canUpdateSupplyRequests', label: 'Update Supply Requests' },
];

export function AccountsPage() {
  const { appUser, adminStats } = useAuth();
  const { suppliers, activityLogs } = useData();
  const { showToast } = useToast();

  const [users, setUsers] = useState<AppUser[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [inspectActivityUser, setInspectActivityUser] = useState<AppUser | null>(null);
  const [busy, setBusy] = useState(false);

  // Create form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [provisionMode, setProvisionMode] = useState<'password' | 'invite'>('invite');
  const [role, setRole] = useState<UserRole>(UserRole.WORKER);
  const [supplierId, setSupplierId] = useState('');
  const [permissions, setPermissions] = useState<UserPermissions>(DEFAULT_WORKER_PERMISSIONS);

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>(UserRole.WORKER);
  const [editSupplierId, setEditSupplierId] = useState('');
  const [editPermissions, setEditPermissions] = useState<UserPermissions>(DEFAULT_WORKER_PERMISSIONS);
  const [editStatus, setEditStatus] = useState<AccountStatus>(AccountStatus.ACTIVE);

  useEffect(() => {
    const u1 = subscribeUsers(setUsers, (err) =>
      showToast('Failed to load users', 'error', getFriendlyErrorMessage(err))
    );
    const u2 = subscribeUserInvites(setInvites, (err) =>
      showToast('Failed to load invitations', 'error', getFriendlyErrorMessage(err))
    );
    return () => {
      u1();
      u2();
    };
  }, [showToast]);

  const activeAdminCount = useMemo(
    () =>
      users.filter(
        (u) => u.role === UserRole.ADMINISTRATOR && u.status === AccountStatus.ACTIVE
      ).length || adminStats.activeAdminCount,
    [users, adminStats.activeAdminCount]
  );

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'All' && u.role !== roleFilter) return false;
      if (statusFilter !== 'All' && u.status !== statusFilter) return false;
      if (!term) return true;
      return (
        u.fullName.toLowerCase().includes(term) ||
        u.email.toLowerCase().includes(term) ||
        u.role.toLowerCase().includes(term)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const pendingInvites = useMemo(() => invites.filter((i) => !i.claimed), [invites]);

  const handleRoleChangeOnCreate = (nextRole: UserRole) => {
    setRole(nextRole);
    if (nextRole === UserRole.ADMINISTRATOR) {
      setPermissions(DEFAULT_ADMIN_PERMISSIONS);
    } else if (nextRole === UserRole.SUPPLIER) {
      setPermissions(DEFAULT_SUPPLIER_PERMISSIONS);
      setSupplierId(suppliers[0]?.id || '');
    } else {
      setPermissions(DEFAULT_WORKER_PERMISSIONS);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) return;
    setBusy(true);
    try {
      const result = await createManagedAccount(
        {
          fullName,
          email,
          password: provisionMode === 'password' ? password : undefined,
          role,
          permissions,
          supplierId: role === UserRole.SUPPLIER ? supplierId : '',
        },
        appUser
      );
      showToast(
        result.mode === 'auth_created' ? 'Account created' : 'Authorization invite issued',
        'success',
        result.mode === 'invite_created'
          ? `${email} can now sign in with Google to activate their ${role} access.`
          : undefined
      );
      setCreateOpen(false);
      setFullName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      showToast('Account creation failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (u: AppUser) => {
    setEditingUser(u);
    setEditName(u.fullName);
    setEditRole(u.role);
    setEditSupplierId(u.supplierId || '');
    setEditPermissions(u.permissions || DEFAULT_WORKER_PERMISSIONS);
    setEditStatus(u.status);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !appUser) return;
    setBusy(true);
    try {
      await updateManagedAccount(
        editingUser,
        {
          fullName: editName,
          role: editRole,
          permissions: editPermissions,
          supplierId: editRole === UserRole.SUPPLIER ? editSupplierId : '',
          status: editStatus,
        },
        appUser
      );
      showToast('Account updated', 'success');
      setEditingUser(null);
    } catch (err) {
      showToast('Update failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (target: AppUser) => {
    if (!appUser) return;
    const nextStatus =
      target.status === AccountStatus.ACTIVE ? AccountStatus.INACTIVE : AccountStatus.ACTIVE;
    try {
      await updateManagedAccount(target, { status: nextStatus }, appUser);
      showToast(
        nextStatus === AccountStatus.ACTIVE ? 'Account reactivated' : 'Account deactivated',
        'success'
      );
    } catch (err) {
      showToast('Status update failed', 'error', getFriendlyErrorMessage(err));
    }
  };

  const handlePasswordReset = async (targetEmail: string) => {
    if (!appUser) return;
    try {
      await sendUserPasswordReset(targetEmail, appUser);
      showToast('Password reset email sent', 'success', `Sent to ${targetEmail}.`);
    } catch (err) {
      showToast('Could not send reset email', 'error', getFriendlyErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Admin Quota Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            User &amp; Role Administration
          </h2>
          <p className="text-xs text-slate-500">
            Active Administrators:{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {activeAdminCount} / 5
            </span>{' '}
            · Public admin registration permanently locked
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            handleRoleChangeOnCreate(UserRole.WORKER);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
        >
          <UserPlus className="h-4 w-4" />
          Create Account
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or email..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="All">All Roles</option>
          {Object.values(UserRole).map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="All">All Statuses</option>
          <option value={AccountStatus.ACTIVE}>Active</option>
          <option value={AccountStatus.INACTIVE}>Inactive</option>
        </select>
      </div>

      {/* Active Accounts Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((u) => {
                const isSelf = u.uid === appUser?.uid;
                return (
                  <tr key={u.uid}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {u.fullName} {isSelf && <span className="text-xs text-slate-400">(You)</span>}
                      </p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {u.role}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold ${
                          u.status === AccountStatus.ACTIVE
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {formatDateTime(u.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {formatDateTime(u.lastLoginAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectActivityUser(u)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="View User Activity"
                        >
                          <Activity className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePasswordReset(u.email)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Send Password Reset Email"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit Account & Permissions"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(u)}
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            {u.status === AccountStatus.ACTIVE ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Google Sign-In Invites */}
      {pendingInvites.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Pending Google Sign-In Authorizations ({pendingInvites.length})
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Users listed below will automatically claim their assigned role upon signing in with Google.
          </p>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {pendingInvites.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {inv.fullName} · {inv.role}
                  </p>
                  <p className="text-xs text-slate-500">{inv.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    appUser &&
                    void deleteInvite(inv.id, inv.email, appUser)
                      .then(() => showToast('Invitation revoked', 'info'))
                      .catch((err) => showToast('Failed', 'error', getFriendlyErrorMessage(err)))
                  }
                  className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  title="Revoke Authorization"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Create Account Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Create User Account</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Role *</label>
                  <select
                    value={role}
                    onChange={(e) => handleRoleChangeOnCreate(e.target.value as UserRole)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={UserRole.WORKER}>Worker</option>
                    <option value={UserRole.SUPPLIER}>Supplier</option>
                    <option value={UserRole.ADMINISTRATOR} disabled={activeAdminCount >= 5}>
                      Administrator ({activeAdminCount}/5)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium">Onboarding Method</label>
                  <select
                    value={provisionMode}
                    onChange={(e) => setProvisionMode(e.target.value as 'password' | 'invite')}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="invite">Google Sign-In Authorization</option>
                    <option value="password">Create Email &amp; Password</option>
                  </select>
                </div>
              </div>

              {provisionMode === 'password' && (
                <div>
                  <label className="block text-xs font-medium">Initial Password *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}

              {role === UserRole.SUPPLIER && (
                <div>
                  <label className="block text-xs font-medium">Assigned Supplier Organization *</label>
                  <select
                    required
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Select supplier...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {role === UserRole.WORKER && (
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Worker Permissions
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {PERMISSION_LABELS.map((item) => (
                      <label key={item.key} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(permissions[item.key])}
                          onChange={(e) =>
                            setPermissions({ ...permissions, [item.key]: e.target.checked })
                          }
                          className="rounded border-slate-300 text-teal-700"
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Account Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Edit Account</h2>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium">Role</label>
                  <select
                    value={editRole}
                    disabled={editingUser.uid === appUser?.uid}
                    onChange={(e) => {
                      const next = e.target.value as UserRole;
                      setEditRole(next);
                      if (next === UserRole.ADMINISTRATOR) setEditPermissions(DEFAULT_ADMIN_PERMISSIONS);
                      if (next === UserRole.SUPPLIER) setEditPermissions(DEFAULT_SUPPLIER_PERMISSIONS);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={UserRole.WORKER}>Worker</option>
                    <option value={UserRole.SUPPLIER}>Supplier</option>
                    <option value={UserRole.ADMINISTRATOR}>Administrator</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Status</label>
                  <select
                    value={editStatus}
                    disabled={editingUser.uid === appUser?.uid}
                    onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={AccountStatus.ACTIVE}>Active</option>
                    <option value={AccountStatus.INACTIVE}>Inactive</option>
                  </select>
                </div>
              </div>

              {editRole === UserRole.SUPPLIER && (
                <div>
                  <label className="block text-xs font-medium">Supplier Organization *</label>
                  <select
                    required
                    value={editSupplierId}
                    onChange={(e) => setEditSupplierId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">Select supplier...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editRole === UserRole.WORKER && (
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="mb-2 text-xs font-semibold">Granular Permissions</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {PERMISSION_LABELS.map((item) => (
                      <label key={item.key} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editPermissions[item.key])}
                          onChange={(e) =>
                            setEditPermissions({ ...editPermissions, [item.key]: e.target.checked })
                          }
                          className="rounded border-slate-300 text-teal-700"
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Activity Log Modal */}
      {inspectActivityUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-semibold">
                  {inspectActivityUser.fullName} — Activity
                </h2>
                <p className="text-xs text-slate-500">{inspectActivityUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectActivityUser(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {activityLogs.filter((l) => l.userId === inspectActivityUser.uid).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No recent activity recorded for this account.
                </p>
              ) : (
                activityLogs
                  .filter((l) => l.userId === inspectActivityUser.uid)
                  .slice(0, 20)
                  .map((log) => (
                    <div key={log.id} className="py-2.5 text-xs">
                      <div className="flex justify-between">
                        <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                          {log.action}
                        </span>
                        <span className="font-mono text-slate-400">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">{log.description}</p>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
