import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  Eye,
  PackageCheck,
  Plus,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import {
  createSupplier,
  createSupplyRequest,
  receiveSupplyRequest,
  SupplierInput,
  updateSupplier,
  updateSupplyRequestBySupplier,
} from '../services/supplierService';
import { getFriendlyErrorMessage } from '../services/firestoreError';
import {
  AccountStatus,
  Supplier,
  SupplyRequest,
  SupplyRequestStatus,
  UserRole,
} from '../types';
import { formatDateTime, formatNumber } from '../utils/format';

export function SuppliersPage() {
  const { appUser } = useAuth();
  const { suppliers, products, supplyRequests } = useData();
  const { showToast } = useToast();

  const isAdmin = appUser?.role === UserRole.ADMINISTRATOR;
  const isSupplier = appUser?.role === UserRole.SUPPLIER;
  const canManageSuppliers = isAdmin || Boolean(appUser?.permissions?.canManageSuppliers);
  const canReceive =
    isAdmin ||
    Boolean(appUser?.permissions?.canRestock) ||
    Boolean(appUser?.permissions?.canManageSuppliers);

  const [tab, setTab] = useState<'requests' | 'directory'>(isSupplier ? 'requests' : 'directory');
  const [search, setSearch] = useState('');
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [inspectSupplier, setInspectSupplier] = useState<Supplier | null>(null);

  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqSupplierId, setReqSupplierId] = useState('');
  const [reqProductId, setReqProductId] = useState('');
  const [reqQty, setReqQty] = useState(25);
  const [reqNotes, setReqNotes] = useState('');

  const [receiveTarget, setReceiveTarget] = useState<SupplyRequest | null>(null);
  const [receivedQty, setReceivedQty] = useState(0);
  const [receiveNotes, setReceiveNotes] = useState('');

  const [supplierUpdateTarget, setSupplierUpdateTarget] = useState<SupplyRequest | null>(null);
  const [supplierNextStatus, setSupplierNextStatus] = useState<
    SupplyRequestStatus.APPROVED | SupplyRequestStatus.PROCESSING | SupplyRequestStatus.REJECTED
  >(SupplyRequestStatus.APPROVED);
  const [approvedQty, setApprovedQty] = useState(0);
  const [supplierNotes, setSupplierNotes] = useState('');

  const [busy, setBusy] = useState(false);

  const [supForm, setSupForm] = useState<SupplierInput>({
    companyName: '',
    contactPerson: '',
    email: '',
    phone: '',
    address: '',
    status: AccountStatus.ACTIVE,
  });

  const filteredSuppliers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (!term) return true;
      return (
        s.companyName.toLowerCase().includes(term) ||
        s.contactPerson.toLowerCase().includes(term) ||
        s.email.toLowerCase().includes(term)
      );
    });
  }, [suppliers, search]);

  const filteredRequests = useMemo(() => {
    const term = search.trim().toLowerCase();
    return supplyRequests.filter((r) => {
      if (!term) return true;
      return (
        r.productName.toLowerCase().includes(term) ||
        (r.supplierName || '').toLowerCase().includes(term) ||
        r.status.toLowerCase().includes(term)
      );
    });
  }, [supplyRequests, search]);

  const openCreateSupplier = () => {
    setEditingSupplier(null);
    setSupForm({
      companyName: '',
      contactPerson: '',
      email: '',
      phone: '',
      address: '',
      status: AccountStatus.ACTIVE,
    });
    setSupModalOpen(true);
  };

  const openEditSupplier = (s: Supplier) => {
    setEditingSupplier(s);
    setSupForm({
      companyName: s.companyName,
      contactPerson: s.contactPerson,
      email: s.email,
      phone: s.phone || '',
      address: s.address || '',
      status: s.status,
    });
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) return;
    setBusy(true);
    try {
      if (editingSupplier) {
        await updateSupplier(editingSupplier.id, supForm, appUser);
        showToast('Supplier updated', 'success');
      } else {
        await createSupplier(supForm, appUser);
        showToast('Supplier created', 'success');
      }
      setSupModalOpen(false);
    } catch (err) {
      showToast('Failed to save supplier', 'error', getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSupplierStatus = async (s: Supplier) => {
    if (!appUser) return;
    const next = s.status === AccountStatus.ACTIVE ? AccountStatus.INACTIVE : AccountStatus.ACTIVE;
    try {
      await updateSupplier(s.id, { status: next }, appUser);
      showToast(`Supplier ${next === AccountStatus.ACTIVE ? 'reactivated' : 'deactivated'}`, 'success');
    } catch (err) {
      showToast('Action failed', 'error', getFriendlyErrorMessage(err));
    }
  };

  const handleCreateSupplyRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser) return;
    const sup = suppliers.find((s) => s.id === reqSupplierId);
    const prod = products.find((p) => p.id === reqProductId);
    if (!sup || !prod) {
      showToast('Select both a supplier and a product', 'error');
      return;
    }
    setBusy(true);
    try {
      await createSupplyRequest(
        {
          supplierId: sup.id,
          supplierName: sup.companyName,
          productId: prod.id,
          productName: prod.name,
          requestedQuantity: reqQty,
          notes: reqNotes,
        },
        appUser
      );
      showToast('Supply request sent', 'success');
      setReqModalOpen(false);
      setReqNotes('');
    } catch (err) {
      showToast('Request failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSupplierUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierUpdateTarget || !appUser) return;
    setBusy(true);
    try {
      await updateSupplyRequestBySupplier(
        supplierUpdateTarget.id,
        supplierNextStatus,
        supplierNextStatus === SupplyRequestStatus.REJECTED ? 0 : approvedQty,
        supplierNotes,
        appUser
      );
      showToast('Supply request updated', 'success');
      setSupplierUpdateTarget(null);
    } catch (err) {
      showToast('Update failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveTarget || !appUser) return;
    setBusy(true);
    try {
      await receiveSupplyRequest(receiveTarget.id, receivedQty, receiveNotes, appUser);
      showToast(
        'Stock received and updated',
        'success',
        `Added ${receivedQty} units of ${receiveTarget.productName} to inventory.`
      );
      setReceiveTarget(null);
    } catch (err) {
      showToast('Receiving failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header / Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          {!isSupplier && (
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTab('directory')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  tab === 'directory'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Suppliers ({suppliers.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('requests')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  tab === 'requests'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Supply Requests ({supplyRequests.length})
              </button>
            </div>
          )}

          {isSupplier && suppliers[0] && (
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {suppliers[0].companyName}
              </h2>
              <p className="text-xs text-slate-500">
                {suppliers[0].contactPerson} · {suppliers[0].email}
              </p>
            </div>
          )}

          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search suppliers or requests..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isSupplier && canReceive && (
            <button
              type="button"
              onClick={() => {
                setReqSupplierId(suppliers[0]?.id || '');
                setReqProductId(products.filter((p) => !p.isArchived)[0]?.id || '');
                setReqQty(25);
                setReqModalOpen(true);
              }}
              disabled={suppliers.length === 0 || products.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Truck className="h-3.5 w-3.5" />
              New Supply Request
            </button>
          )}

          {canManageSuppliers && !isSupplier && (
            <button
              type="button"
              onClick={openCreateSupplier}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Supplier
            </button>
          )}
        </div>
      </div>

      {tab === 'directory' && !isSupplier ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Contact Person</th>
                  <th className="px-4 py-3">Email &amp; Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                      No suppliers configured yet.
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {s.companyName}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {s.contactPerson}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        <p>{s.email}</p>
                        {s.phone && <p>{s.phone}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold ${
                            s.status === AccountStatus.ACTIVE
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInspectSupplier(s)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="View Assigned Products & History"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {canManageSuppliers && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditSupplier(s)}
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Edit Supplier"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleSupplierStatus(s)}
                                className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                {s.status === AccountStatus.ACTIVE ? 'Deactivate' : 'Reactivate'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Requested</th>
                  <th className="px-4 py-3 text-right">Approved / Received</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                      No supply requests found.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((req) => {
                    const canSupplierAct =
                      isSupplier &&
                      req.status !== SupplyRequestStatus.COMPLETED &&
                      req.status !== SupplyRequestStatus.REJECTED;
                    const canStoreReceive =
                      !isSupplier &&
                      canReceive &&
                      (req.status === SupplyRequestStatus.APPROVED ||
                        req.status === SupplyRequestStatus.PROCESSING);

                    return (
                      <tr key={req.id}>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTime(req.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {req.productName}
                          </p>
                          {req.notes && <p className="text-xs text-slate-500">{req.notes}</p>}
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {req.supplierName || req.supplierId}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatNumber(req.requestedQuantity)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                          {req.receivedQuantity
                            ? `Rec: ${req.receivedQuantity}`
                            : req.approvedQuantity !== undefined
                              ? `Appr: ${req.approvedQuantity}`
                              : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-semibold ${
                              req.status === SupplyRequestStatus.COMPLETED
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : req.status === SupplyRequestStatus.REJECTED
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : req.status === SupplyRequestStatus.PENDING
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-teal-700 dark:text-teal-400'
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canSupplierAct && (
                            <button
                              type="button"
                              onClick={() => {
                                setSupplierUpdateTarget(req);
                                setSupplierNextStatus(SupplyRequestStatus.APPROVED);
                                setApprovedQty(req.requestedQuantity);
                                setSupplierNotes(req.notes || '');
                              }}
                              className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                            >
                              Update Status
                            </button>
                          )}
                          {canStoreReceive && (
                            <button
                              type="button"
                              onClick={() => {
                                setReceiveTarget(req);
                                setReceivedQty(req.approvedQuantity || req.requestedQuantity);
                                setReceiveNotes('');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                            >
                              <PackageCheck className="h-3.5 w-3.5" />
                              Receive Stock
                            </button>
                          )}
                          {req.status === SupplyRequestStatus.COMPLETED && (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Received
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create/Edit Supplier Modal */}
      {supModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">
                {editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSupplier} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium">Company Name *</label>
                <input
                  type="text"
                  required
                  value={supForm.companyName}
                  onChange={(e) => setSupForm({ ...supForm, companyName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Contact Person *</label>
                <input
                  type="text"
                  required
                  value={supForm.contactPerson}
                  onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Email *</label>
                <input
                  type="email"
                  required
                  value={supForm.email}
                  onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Phone</label>
                <input
                  type="text"
                  value={supForm.phone}
                  onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Address</label>
                <input
                  type="text"
                  value={supForm.address}
                  onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSupModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Supplier Details Modal */}
      {inspectSupplier && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-semibold">
                  {inspectSupplier.companyName}
                </h2>
                <p className="text-xs text-slate-500">
                  {inspectSupplier.contactPerson} · {inspectSupplier.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectSupplier(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-sm">
              <div>
                <h3 className="text-xs font-semibold text-slate-500">Supplied Products</h3>
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {products.filter((p) => p.supplierId === inspectSupplier.id).length === 0 ? (
                    <li className="py-2 text-xs text-slate-400">No linked products yet.</li>
                  ) : (
                    products
                      .filter((p) => p.supplierId === inspectSupplier.id)
                      .map((p) => (
                        <li key={p.id} className="flex justify-between py-2 text-xs">
                          <span className="font-medium">{p.name}</span>
                          <span className="font-mono text-slate-500">
                            {p.sku} · {p.stockQuantity} in stock
                          </span>
                        </li>
                      ))
                  )}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-500">Supply History</h3>
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {supplyRequests.filter((r) => r.supplierId === inspectSupplier.id).length === 0 ? (
                    <li className="py-2 text-xs text-slate-400">No supply requests yet.</li>
                  ) : (
                    supplyRequests
                      .filter((r) => r.supplierId === inspectSupplier.id)
                      .slice(0, 10)
                      .map((r) => (
                        <li key={r.id} className="flex justify-between py-2 text-xs">
                          <span>
                            {r.productName} (Req: {r.requestedQuantity})
                          </span>
                          <span className="font-semibold">{r.status}</span>
                        </li>
                      ))
                  )}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Supply Request Modal */}
      {reqModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Create Supply Request</h2>
              <button
                type="button"
                onClick={() => setReqModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSupplyRequest} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium">Supplier *</label>
                <select
                  required
                  value={reqSupplierId}
                  onChange={(e) => setReqSupplierId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  {suppliers
                    .filter((s) => s.status === AccountStatus.ACTIVE)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">Product *</label>
                <select
                  required
                  value={reqProductId}
                  onChange={(e) => setReqProductId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  {products
                    .filter((p) => !p.isArchived)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">Requested Quantity *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={reqQty}
                  onChange={(e) => setReqQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Notes</label>
                <textarea
                  rows={2}
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReqModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'Sending...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Status Update Modal */}
      {supplierUpdateTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Update Supply Request</h2>
              <button
                type="button"
                onClick={() => setSupplierUpdateTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSupplierUpdateSubmit} className="mt-4 space-y-4">
              <p className="text-sm font-medium">{supplierUpdateTarget.productName}</p>
              <div>
                <label className="block text-xs font-medium">Next Status</label>
                <select
                  value={supplierNextStatus}
                  onChange={(e) =>
                    setSupplierNextStatus(e.target.value as typeof supplierNextStatus)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value={SupplyRequestStatus.APPROVED}>Approved</option>
                  <option value={SupplyRequestStatus.PROCESSING}>Processing / In Transit</option>
                  <option value={SupplyRequestStatus.REJECTED}>Rejected</option>
                </select>
              </div>
              {supplierNextStatus !== SupplyRequestStatus.REJECTED && (
                <div>
                  <label className="block text-xs font-medium">Approved Quantity</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={approvedQty}
                    onChange={(e) => setApprovedQty(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium">Delivery / Status Notes</label>
                <textarea
                  rows={2}
                  value={supplierNotes}
                  onChange={(e) => setSupplierNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSupplierUpdateTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {busy ? 'Updating...' : 'Save Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Explicit Warehouse Receiving Modal */}
      {receiveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Receive Delivery into Stock</h2>
              <button
                type="button"
                onClick={() => setReceiveTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleReceiveSubmit} className="mt-4 space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Confirming receipt for <span className="font-semibold text-slate-900 dark:text-white">{receiveTarget.productName}</span>{' '}
                will atomically increment product stock and permanently mark this request Completed.
              </p>
              <div>
                <label className="block text-xs font-medium">Actual Received Quantity *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={receivedQty}
                  onChange={(e) => setReceivedQty(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Receiving Notes</label>
                <input
                  type="text"
                  value={receiveNotes}
                  onChange={(e) => setReceiveNotes(e.target.value)}
                  placeholder="e.g. Inspected and shelved"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReceiveTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {busy ? 'Receiving...' : 'Confirm & Increment Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
