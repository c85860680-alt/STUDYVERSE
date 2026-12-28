import React, { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coins,
  History,
  Lock,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { apiGet, apiPost, apiPut } from '../lib/api';
import { CursorClickLoader, StudyverseSpinner } from '../components/Brand';

type AdminTab = 'overview' | 'users' | 'guest' | 'settings' | 'transactions';

interface AdminUserRow {
  uid: string;
  displayName: string;
  email: string;
  role: string;
  gradeLevel: number;
  createdAt: number;
  lastActiveAt: number;
  balance: number;
  totalDistributed: number;
  totalConsumed: number;
}

interface AdminTxRow {
  id: string;
  idempotencyKey: string;
  userId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  featureKey: string;
  status: string;
  actorUid: string;
  note: string;
  createdAt: number;
}

interface AdminDashboardPayload {
  adminEmail: string;
  adminUid: string;
  aiConfigured: boolean;
  serverNowMs: number;
  kpis: {
    totalRegisteredUsers: number;
    totalActiveUsers: number;
    totalCreditsDistributed: number;
    totalCreditsConsumed: number;
    totalGuestAccounts: number;
  };
  users: AdminUserRow[];
  guestAccount: {
    active: boolean;
    guestId: string;
    displayName: string;
    balance: number;
    startingCredits: number;
    totalConsumed: number;
    lastResetAt: number;
    nextResetEligibleAt: number;
    remainingMs: number;
    lastActiveAt: number;
    usageCountByFeature: Record<string, number>;
  };
  settings: {
    defaultRegisteredCredits: number;
    guestStartingCredits: number;
    guestResetIntervalHours: number;
    guestEnabled: boolean;
    guestAllowedFeatures: string[];
    guestFeatureLimits: Record<string, number>;
    announcement: string;
  };
  featureCosts: Record<string, number>;
  featureLabels: Record<string, string>;
  recentTransactions: AdminTxRow[];
}

function makeIdempotencyKey(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${m}m`;
}

export const AdminDashboard: React.FC = () => {
  const [status, setStatus] = useState<'verifying' | 'authorized' | 'denied'>('verifying');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [search, setSearch] = useState('');
  const [loadingDash, setLoadingDash] = useState(false);

  // Action busy locks per user to prevent double clicks
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Custom credit modal
  const [adjustModal, setAdjustModal] = useState<{
    user: AdminUserRow;
    action: 'add_custom' | 'deduct_custom';
    amount: string;
    note: string;
    idempotencyKey: string;
  } | null>(null);

  // User history drawer
  const [historyDrawer, setHistoryDrawer] = useState<{
    user: AdminUserRow;
    transactions: AdminTxRow[];
    loading: boolean;
  } | null>(null);

  // Settings form state
  const [draftSettings, setDraftSettings] = useState<AdminDashboardPayload['settings'] | null>(null);
  const [draftCosts, setDraftCosts] = useState<Record<string, number>>({});
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 4500);
  };

  const loadDashboard = useCallback(async (q = '') => {
    setLoadingDash(true);
    try {
      const payload = await apiGet<AdminDashboardPayload>(
        `/api/admin/dashboard${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`
      );
      setData(payload);
      setDraftSettings((prev) => prev ?? payload.settings);
      setDraftCosts((prev) => (Object.keys(prev).length ? prev : payload.featureCosts));
      setStatus('authorized');
      setError('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Admin verification failed.';
      setError(msg);
      setStatus('denied');
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard('');
  }, [loadDashboard]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadDashboard(search);
  };

  const handleAdd500 = async (user: AdminUserRow) => {
    if (busyUserId) return;
    setBusyUserId(user.uid);
    try {
      const res = await apiPost<{ duplicate: boolean; credits: { balance: number } }>('/api/admin/credits/adjust', {
        userId: user.uid,
        action: 'add_500',
        note: 'Admin quick grant (+500 credits)',
        idempotencyKey: makeIdempotencyKey(`add500_${user.uid}`),
      });
      showToast(
        'ok',
        res.duplicate
          ? 'Duplicate request ignored — credits were already added.'
          : `Added 500 credits to ${user.displayName}. New balance: ${res.credits.balance}.`
      );
      await loadDashboard(search);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to add 500 credits.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleCustomAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModal || busyUserId) return;
    const amt = Math.floor(Number(adjustModal.amount));
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('err', 'Enter a positive whole number of credits.');
      return;
    }
    setBusyUserId(adjustModal.user.uid);
    try {
      const res = await apiPost<{ duplicate: boolean; credits: { balance: number } }>('/api/admin/credits/adjust', {
        userId: adjustModal.user.uid,
        action: adjustModal.action,
        amount: amt,
        note: adjustModal.note.trim() || undefined,
        idempotencyKey: adjustModal.idempotencyKey,
      });
      showToast(
        'ok',
        res.duplicate
          ? 'Duplicate adjustment ignored.'
          : `${adjustModal.action === 'add_custom' ? 'Added' : 'Deducted'} ${amt} credits for ${adjustModal.user.displayName}. New balance: ${res.credits.balance}.`
      );
      setAdjustModal(null);
      await loadDashboard(search);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not adjust credits.');
    } finally {
      setBusyUserId(null);
    }
  };

  const openHistory = async (user: AdminUserRow) => {
    setHistoryDrawer({ user, transactions: [], loading: true });
    try {
      const res = await apiGet<{ transactions: AdminTxRow[] }>(`/api/admin/users/${encodeURIComponent(user.uid)}/history`);
      setHistoryDrawer({ user, transactions: res.transactions || [], loading: false });
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not load user credit history.');
      setHistoryDrawer(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftSettings) return;
    setSavingSettings(true);
    try {
      const updated = await apiPut<{
        settings: AdminDashboardPayload['settings'];
        featureCosts: Record<string, number>;
      }>('/api/admin/settings', {
        settings: draftSettings,
        featureCosts: draftCosts,
      });
      setDraftSettings(updated.settings);
      setDraftCosts(updated.featureCosts);
      showToast('ok', 'Admin settings & credit costs saved. Changes to default credits apply only to NEW signups.');
      await loadDashboard(search);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleReleaseGuest = async () => {
    try {
      await apiPost('/api/admin/guest/reset-lock', {});
      showToast('ok', 'Active guest session lock released.');
      await loadDashboard(search);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to release guest lock.');
    }
  };

  const toggleGuestFeature = (key: string) => {
    if (!draftSettings) return;
    const exists = draftSettings.guestAllowedFeatures.includes(key);
    setDraftSettings({
      ...draftSettings,
      guestAllowedFeatures: exists
        ? draftSettings.guestAllowedFeatures.filter((k) => k !== key)
        : [...draftSettings.guestAllowedFeatures, key],
    });
  };

  if (status === 'verifying') {
    return (
      <div className="py-24 flex justify-center">
        <StudyverseSpinner label="Verifying administrator credentials with server..." />
      </div>
    );
  }

  if (status === 'denied' || !data) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-12 text-center max-w-lg mx-auto">
        <Lock className="w-10 h-10 mx-auto text-rose-500" />
        <h2 className="mt-4 text-xl font-bold text-[#10152B] dark:text-white">Access Restricted</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{error}</p>
      </div>
    );
  }

  const roleChartData = [
    { role: 'Students', count: data.users.filter((u) => u.role === 'student').length },
    { role: 'Teachers', count: data.users.filter((u) => u.role === 'teacher').length },
    { role: 'Parents', count: data.users.filter((u) => u.role === 'parent').length },
  ];

  const allFeatureKeys = Object.keys(data.featureLabels || data.featureCosts || {});

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#10152B] text-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#7047EB]/30 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-[#A78BFA]" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold">STUDYVERSE Admin Console</h2>
            <p className="text-xs text-slate-300">
              Server-verified admin: {data.adminEmail} · AI {data.aiConfigured ? 'Connected' : 'Missing Key'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard(search)}
          disabled={loadingDash}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2 text-xs font-bold cursor-pointer"
        >
          {loadingDash ? <CursorClickLoader size="xs" tone="light" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh Data
        </button>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          className={`rounded-xl p-3.5 text-xs font-bold flex items-center gap-2 border ${
            toast.kind === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-900/25 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-900/25 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200'
          }`}
        >
          {toast.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 p-1 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52]">
        {[
          { id: 'overview' as AdminTab, label: 'Overview', icon: ShieldCheck },
          { id: 'users' as AdminTab, label: `Users & Credits (${data.kpis.totalRegisteredUsers})`, icon: Users },
          { id: 'guest' as AdminTab, label: 'Single Guest Account', icon: Clock },
          { id: 'settings' as AdminTab, label: 'Settings & Costs', icon: Settings },
          { id: 'transactions' as AdminTab, label: 'Transactions Log', icon: History },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
              tab === item.id
                ? 'sv-gradient-bg text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <item.icon className="w-3.5 h-3.5" />
            {item.label}
          </button>
        ))}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {[
          { label: 'Registered Users', value: data.kpis.totalRegisteredUsers, color: 'text-[#10152B] dark:text-white' },
          { label: 'Active Users (7d)', value: data.kpis.totalActiveUsers, color: 'text-[#19B8A6]' },
          { label: 'Credits Distributed', value: data.kpis.totalCreditsDistributed, color: 'text-[#7047EB] dark:text-[#C4B5FD]' },
          { label: 'Credits Consumed', value: data.kpis.totalCreditsConsumed, color: 'text-[#E83E8C]' },
          { label: 'Guest Accounts Active', value: `${data.kpis.totalGuestAccounts} / 1`, color: 'text-[#FF914D]' },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className={`mt-1.5 text-2xl font-extrabold tabular-nums ${k.color}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Registered Accounts by Role</h3>
            <div className="mt-4 h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={roleChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="role" stroke="#94a3b8" fontSize={12} />
                  <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#7047EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Guest Slot Snapshot</h3>
            <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Slot Status:</span>
                <span className={`font-extrabold ${data.guestAccount.active ? 'text-emerald-600' : 'text-slate-500'}`}>
                  {data.guestAccount.active ? 'ACTIVE (1 / 1 occupied)' : 'AVAILABLE (0 / 1)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Guest Balance:</span>
                <span className="font-extrabold text-[#10152B] dark:text-white tabular-nums">
                  {data.guestAccount.balance} / {data.guestAccount.startingCredits}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Conditional Reset Timer:</span>
                <span className="font-bold text-[#7047EB] dark:text-[#C4B5FD]">
                  {data.guestAccount.remainingMs > 0 ? `${fmtDuration(data.guestAccount.remainingMs)} remaining` : 'Elapsed (resets only if balance = 0)'}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Every credit grant, deduction, reservation, failure refund, and guest reset is strictly server-authoritative with idempotency keys preventing duplicate charges or double grants.
            </p>
          </div>
        </div>
      )}

      {/* TAB: USERS & CREDITS */}
      {tab === 'users' && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 space-y-4">
          <form onSubmit={handleSearch} className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, email, or account ID / UID..."
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-9 pr-3 py-2 text-xs text-[#10152B] dark:text-white"
              />
            </div>
            <button type="submit" className="rounded-xl bg-[#10152B] dark:bg-white text-white dark:text-[#10152B] px-4 py-2 text-xs font-bold cursor-pointer">
              Search
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-[11px] text-slate-500 border-b border-[#E4E7F5] dark:border-[#222B52]">
                <tr>
                  <th className="py-2.5 pr-3">Account</th>
                  <th className="py-2.5 px-3">Created</th>
                  <th className="py-2.5 px-3">Last Active</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 pl-3 text-right">Credit Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
                {data.users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No registered accounts found matching your query.
                    </td>
                  </tr>
                ) : (
                  data.users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 pr-3">
                        <div className="font-bold text-[#10152B] dark:text-white">{u.displayName}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                        <div className="text-[10px] font-mono text-slate-400">{u.uid}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                        {new Date(u.lastActiveAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span className="inline-flex items-center gap-1 font-extrabold text-sm text-[#7047EB] dark:text-[#C4B5FD]">
                          <Coins className="w-3.5 h-3.5" />
                          {u.balance}
                        </span>
                        <div className="text-[10px] text-slate-400">Used: {u.totalConsumed}</div>
                      </td>
                      <td className="py-3 pl-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busyUserId === u.uid}
                            onClick={() => void handleAdd500(u)}
                            className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#7047EB] to-[#E83E8C] text-white px-2.5 py-1.5 font-extrabold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            +500 Credits
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === u.uid}
                            onClick={() =>
                              setAdjustModal({
                                user: u,
                                action: 'add_custom',
                                amount: '100',
                                note: '',
                                idempotencyKey: makeIdempotencyKey(`addc_${u.uid}`),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-2 py-1.5 font-bold cursor-pointer"
                            title="Add custom credits"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            Add
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === u.uid}
                            onClick={() =>
                              setAdjustModal({
                                user: u,
                                action: 'deduct_custom',
                                amount: '50',
                                note: '',
                                idempotencyKey: makeIdempotencyKey(`dedc_${u.uid}`),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-2 py-1.5 font-bold cursor-pointer"
                            title="Deduct custom credits"
                          >
                            <MinusCircle className="w-3.5 h-3.5" />
                            Deduct
                          </button>
                          <button
                            type="button"
                            onClick={() => void openHistory(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] text-slate-700 dark:text-slate-200 px-2 py-1.5 font-bold cursor-pointer"
                            title="View credit history"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: GUEST ACCOUNT */}
      {tab === 'guest' && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">Global Single Guest Account</h3>
              <p className="text-xs text-slate-500">Strictly 1 active guest session enforced server-side with SHA-256 session lock.</p>
            </div>
            {data.guestAccount.active && (
              <button
                type="button"
                onClick={() => void handleReleaseGuest()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-4 py-2 text-xs font-bold cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Release Active Guest Lock
              </button>
            )}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
              <div className="text-[11px] text-slate-500">Lock Status</div>
              <div className={`mt-1 text-lg font-extrabold ${data.guestAccount.active ? 'text-emerald-600' : 'text-slate-400'}`}>
                {data.guestAccount.active ? 'Occupied (1/1)' : 'Free (0/1)'}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
              <div className="text-[11px] text-slate-500">Remaining Credits</div>
              <div className="mt-1 text-lg font-extrabold text-[#7047EB] dark:text-[#C4B5FD] tabular-nums">
                {data.guestAccount.balance} / {data.guestAccount.startingCredits}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
              <div className="text-[11px] text-slate-500">Total Consumed</div>
              <div className="mt-1 text-lg font-extrabold text-[#E83E8C] tabular-nums">{data.guestAccount.totalConsumed}</div>
            </div>
            <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
              <div className="text-[11px] text-slate-500">Reset Eligible In</div>
              <div className="mt-1 text-lg font-extrabold text-[#19B8A6] tabular-nums">
                {data.guestAccount.remainingMs > 0 ? fmtDuration(data.guestAccount.remainingMs) : 'Time Elapsed'}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#7047EB]/8 border border-[#7047EB]/25 p-4 text-xs text-slate-700 dark:text-slate-200">
            <strong>Updated 12-Hour Conditional Reset Policy:</strong> Guest credits restore to{' '}
            <strong>{data.settings.guestStartingCredits}</strong> ONLY when <strong>BOTH</strong>{' '}
            {data.settings.guestResetIntervalHours} hours have elapsed since{' '}
            {new Date(data.guestAccount.lastResetAt).toLocaleString()} <strong>AND</strong> remaining guest balance equals{' '}
            <strong>0</strong>. Registered users are never affected by guest resets.
          </div>

          <div>
            <div className="text-xs font-bold text-[#10152B] dark:text-white mb-2">Current Window Usage Counts</div>
            <div className="grid sm:grid-cols-3 gap-2">
              {Object.entries(data.guestAccount.usageCountByFeature || {}).length === 0 ? (
                <p className="text-xs text-slate-500">No guest AI calls in the current reset window.</p>
              ) : (
                Object.entries(data.guestAccount.usageCountByFeature).map(([k, count]) => (
                  <div key={k} className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-2 flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{data.featureLabels[k] || k}</span>
                    <span className="font-extrabold text-[#7047EB] tabular-nums">{count} uses</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: SETTINGS & CREDIT COSTS */}
      {tab === 'settings' && draftSettings && (
        <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-6">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-5">
            <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">System & Guest Policy Settings</h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Default Registered Credits (new signups only)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draftSettings.defaultRegisteredCredits}
                  onChange={(e) => setDraftSettings({ ...draftSettings, defaultRegisteredCredits: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm font-bold tabular-nums text-[#10152B] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Guest Starting Credits
                </label>
                <input
                  type="number"
                  min={0}
                  value={draftSettings.guestStartingCredits}
                  onChange={(e) => setDraftSettings({ ...draftSettings, guestStartingCredits: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm font-bold tabular-nums text-[#10152B] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Guest Conditional Reset Interval (hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={draftSettings.guestResetIntervalHours}
                  onChange={(e) => setDraftSettings({ ...draftSettings, guestResetIntervalHours: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm font-bold tabular-nums text-[#10152B] dark:text-white"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draftSettings.guestEnabled}
                onChange={(e) => setDraftSettings({ ...draftSettings, guestEnabled: e.target.checked })}
                className="rounded accent-[#7047EB]"
              />
              Enable Single Guest Account Access
            </label>

            <div>
              <div className="text-xs font-bold text-[#10152B] dark:text-white mb-2">
                Allowed Features & Usage Limits for Guest Account
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {allFeatureKeys.map((key) => {
                  const allowed = draftSettings.guestAllowedFeatures.includes(key);
                  return (
                    <div
                      key={key}
                      className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 text-xs ${
                        allowed ? 'border-[#19B8A6] bg-[#19B8A6]/8' : 'border-[#E4E7F5] dark:border-[#222B52]'
                      }`}
                    >
                      <label className="inline-flex items-center gap-2 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={allowed}
                          onChange={() => toggleGuestFeature(key)}
                          className="rounded accent-[#19B8A6]"
                        />
                        <span className="truncate font-semibold text-[#10152B] dark:text-white">
                          {data.featureLabels[key] || key}
                        </span>
                      </label>
                      {allowed && (
                        <input
                          type="number"
                          min={0}
                          value={draftSettings.guestFeatureLimits[key] ?? 5}
                          onChange={(e) =>
                            setDraftSettings({
                              ...draftSettings,
                              guestFeatureLimits: {
                                ...draftSettings.guestFeatureLimits,
                                [key]: Number(e.target.value),
                              },
                            })
                          }
                          title="Max uses per reset window"
                          className="w-14 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21] px-1.5 py-1 text-[11px] font-bold text-right tabular-nums"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">Feature Credit Costs</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {allFeatureKeys.map((key) => (
                <div key={key} className="flex items-center justify-between gap-3 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                    {data.featureLabels[key] || key}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={draftCosts[key] ?? 0}
                    onChange={(e) => setDraftCosts({ ...draftCosts, [key]: Number(e.target.value) })}
                    className="w-16 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-2 py-1 text-right font-extrabold tabular-nums text-[#7047EB] dark:text-[#C4B5FD]"
                  />
                </div>
              ))}
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="rounded-xl px-6 py-2.5 text-sm font-extrabold text-white sv-gradient-bg cursor-pointer disabled:opacity-50"
            >
              {savingSettings ? 'Saving...' : 'Save Settings & Credit Costs'}
            </button>
          </div>
        </form>
      )}

      {/* TAB: TRANSACTIONS LOG */}
      {tab === 'transactions' && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-[11px] text-slate-500 border-b border-[#E4E7F5] dark:border-[#222B52]">
              <tr>
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 px-3">User</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Note</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 pl-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
              {data.recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">No credit transactions recorded yet.</td>
                </tr>
              ) : (
                data.recentTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 pr-3 text-slate-500 whitespace-nowrap">{new Date(tx.createdAt).toLocaleString()}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">{tx.userId.slice(0, 14)}</td>
                    <td className="py-2.5 px-3 font-semibold">{tx.type}</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{tx.note}</td>
                    <td className="py-2.5 px-3 capitalize">{tx.status}</td>
                    <td className={`py-2.5 pl-3 text-right font-extrabold tabular-nums ${tx.amount > 0 ? 'text-emerald-600' : tx.amount < 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                      {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Custom Credit Modal */}
      {adjustModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleCustomAdjust(e)}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">
                {adjustModal.action === 'add_custom' ? 'Add Custom Credits' : 'Deduct Custom Credits'}
              </h3>
              <button type="button" onClick={() => setAdjustModal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-slate-500">
              Account: <strong>{adjustModal.user.displayName}</strong> ({adjustModal.user.email}) · Current Balance:{' '}
              <strong>{adjustModal.user.balance}</strong>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Credit Amount</label>
              <input
                type="number"
                min={1}
                required
                value={adjustModal.amount}
                onChange={(e) => setAdjustModal({ ...adjustModal, amount: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Reason / Admin Note (optional)</label>
              <input
                type="text"
                value={adjustModal.note}
                onChange={(e) => setAdjustModal({ ...adjustModal, note: e.target.value })}
                placeholder="e.g., Monthly scholarship bonus"
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdjustModal(null)} className="rounded-xl px-4 py-2 text-xs font-bold border border-[#E4E7F5] dark:border-[#222B52] cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyUserId === adjustModal.user.uid}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold text-white cursor-pointer ${
                  adjustModal.action === 'add_custom' ? 'bg-emerald-600' : 'bg-rose-600'
                }`}
              >
                {adjustModal.action === 'add_custom' ? 'Confirm Add' : 'Confirm Deduct'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Per-User History Drawer */}
      {historyDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">
                  Credit History: {historyDrawer.user.displayName}
                </h3>
                <p className="text-xs text-slate-500">{historyDrawer.user.email} · Balance: {historyDrawer.user.balance}</p>
              </div>
              <button type="button" onClick={() => setHistoryDrawer(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {historyDrawer.loading ? (
              <StudyverseSpinner label="Loading credit history..." />
            ) : historyDrawer.transactions.length === 0 ? (
              <p className="text-xs text-slate-500">No credit history for this account yet.</p>
            ) : (
              <div className="divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
                {historyDrawer.transactions.map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-[#10152B] dark:text-white">{tx.note}</div>
                      <div className="text-[11px] text-slate-500">
                        {new Date(tx.createdAt).toLocaleString()} · {tx.type} · {tx.status}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`font-extrabold tabular-nums ${tx.amount > 0 ? 'text-emerald-600' : tx.amount < 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                        {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                      </div>
                      <div className="text-[10px] text-slate-400">Bal: {tx.balanceAfter}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
