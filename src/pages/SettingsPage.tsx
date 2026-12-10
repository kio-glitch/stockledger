import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  Moon,
  RefreshCw,
  Save,
  Sparkles,
  Sun,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { firebaseConfig, testConnection } from '../firebase/config';
import { seedDemoData, updateSystemSettings } from '../services/reportService';
import { getFriendlyErrorMessage } from '../services/firestoreError';
import { SystemSettings, UserRole } from '../types';

export function SettingsPage() {
  const { appUser } = useAuth();
  const { settings } = useData();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const isAdmin = appUser?.role === UserRole.ADMINISTRATOR;

  const [form, setForm] = useState<SystemSettings>(settings);
  const [saving, setSaving] = useState(false);

  const [connResult, setConnResult] = useState<{
    connected: boolean;
    latencyMs: number;
    projectId: string;
    databaseId: string;
    error?: string;
  } | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  const [seedDialogOpen, setSeedDialogOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser || !isAdmin) return;
    setSaving(true);
    try {
      await updateSystemSettings(form, appUser);
      showToast('System settings saved', 'success');
    } catch (err) {
      showToast('Failed to save settings', 'error', getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRunConnectionTest = async () => {
    setTestingConn(true);
    try {
      const result = await testConnection();
      setConnResult(result);
      if (result.connected) {
        showToast(
          'Firestore connection verified',
          'success',
          `Connected to ${result.projectId} (${result.latencyMs}ms).`
        );
      } else {
        showToast('Connection test failed', 'error', result.error);
      }
    } finally {
      setTestingConn(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!appUser || !isAdmin) return;
    setSeeding(true);
    try {
      const res = await seedDemoData(appUser);
      showToast(
        'Demo catalog seeded',
        'success',
        res.createdCount > 0
          ? `Added ${res.createdCount} tagged demo records (no historical sales).`
          : 'Demo records already exist.'
      );
      setSeedDialogOpen(false);
    } catch (err) {
      showToast('Demo seed failed', 'error', getFriendlyErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Appearance & Firebase Connection Test */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Firestore Connection Test
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Verify live read connectivity against the provisioned Cloud Firestore database.
              </p>
            </div>
            <Database className="h-5 w-5 text-teal-700 shrink-0" />
          </div>

          <dl className="mt-4 space-y-2 rounded-lg border border-slate-100 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Firebase Project ID</dt>
              <dd className="font-mono font-semibold">{firebaseConfig.projectId}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Database ID</dt>
              <dd className="font-mono font-semibold truncate max-w-[240px]">
                {firebaseConfig.firestoreDatabaseId || '(default)'}
              </dd>
            </div>
          </dl>

          {connResult && (
            <div
              className={`mt-4 flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                connResult.connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
              }`}
            >
              {connResult.connected ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <p className="font-semibold">
                  {connResult.connected
                    ? `Connected (${connResult.latencyMs}ms round-trip)`
                    : 'Connection Failed'}
                </p>
                {connResult.error && <p className="mt-0.5">{connResult.error}</p>}
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRunConnectionTest}
              disabled={testingConn}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingConn ? 'animate-spin' : ''}`} />
              {testingConn ? 'Testing Connection...' : 'Test Firestore Connection'}
            </button>
            <a
              href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/overview`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              Open Firebase Console <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Display Preferences &amp; Demo Data
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Switch workspace theme or optionally populate sample catalog records.
            </p>

            <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-100 p-3.5 dark:border-slate-800">
              <div>
                <p className="text-sm font-medium">Interface Theme</p>
                <p className="text-xs text-slate-500">
                  Currently using {theme === 'dark' ? 'Dark' : 'Light'} mode
                </p>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                Toggle Theme
              </button>
            </div>
          </div>

          {isAdmin && (
            <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-100 p-3.5 dark:border-slate-800">
              <div>
                <p className="text-sm font-medium">Seed Demo Catalog</p>
                <p className="text-xs text-slate-500">
                  Non-destructive; tags demo suppliers &amp; products without fake historical sales.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSeedDialogOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                Seed Demo Data
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Store & Receipt Settings (Admin writable) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Store, Currency &amp; Receipt Settings
            </h2>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Configure store branding, currency formatting, and default low-stock alert thresholds.'
                : 'Read-only view. Only administrators can modify storewide settings.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">Store Name *</label>
              <input
                type="text"
                required
                disabled={!isAdmin}
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Contact Email</label>
              <input
                type="email"
                disabled={!isAdmin}
                value={form.contactEmail || ''}
                onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Contact Phone</label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.contactPhone || ''}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Currency Code *</label>
              <input
                type="text"
                required
                disabled={!isAdmin}
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                placeholder="USD or PHP"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Currency Symbol *</label>
              <input
                type="text"
                required
                disabled={!isAdmin}
                value={form.currencySymbol}
                onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                placeholder="$ or ₱"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Default Low-Stock Threshold *</label>
              <input
                type="number"
                min="0"
                required
                disabled={!isAdmin}
                value={form.defaultLowStockThreshold}
                onChange={(e) =>
                  setForm({ ...form, defaultLowStockThreshold: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium">Store Address</label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.storeAddress || ''}
                onChange={(e) => setForm({ ...form, storeAddress: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Receipt Header Note</label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.receiptHeader || ''}
                onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">Receipt Footer Note</label>
            <input
              type="text"
              disabled={!isAdmin}
              value={form.receiptFooter || ''}
              onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          {isAdmin && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          )}
        </form>
      </section>

      <ConfirmDialog
        open={seedDialogOpen}
        title="Seed Non-Destructive Demo Catalog?"
        description="This creates up to 2 demo suppliers, 5 demo products, and 1 pending supply request tagged with isDemo: true. Existing records and sales history are untouched."
        confirmLabel="Seed Demo Records"
        loading={seeding}
        onConfirm={handleSeedDemo}
        onCancel={() => setSeedDialogOpen(false)}
      />
    </div>
  );
}
