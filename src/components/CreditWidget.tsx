import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Clock,
  Coins,
  History,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CursorClickLoader } from './Brand';

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function useServerCountdown(nextResetEligibleAt?: number, serverNowMs?: number): number {
  const [remainingMs, setRemainingMs] = useState(0);

  useEffect(() => {
    if (!nextResetEligibleAt || !serverNowMs) {
      setRemainingMs(0);
      return;
    }
    const clockOffset = serverNowMs - Date.now();
    const update = () => {
      const approxServerNow = Date.now() + clockOffset;
      setRemainingMs(Math.max(0, nextResetEligibleAt - approxServerNow));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [nextResetEligibleAt, serverNowMs]);

  return remainingMs;
}

export const CreditBalanceCard: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const { creditSummary, refreshCredits, setRoute, profile } = useApp();
  const [busy, setBusy] = useState(false);

  const remainingMs = useServerCountdown(creditSummary?.nextResetEligibleAt, creditSummary?.serverNowMs);

  const handleRefresh = async () => {
    setBusy(true);
    try {
      await refreshCredits();
    } finally {
      setBusy(false);
    }
  };

  if (!creditSummary) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 text-center space-y-3">
        <Coins className="w-8 h-8 mx-auto text-[#FF914D]" />
        <div className="text-sm font-bold text-[#10152B] dark:text-white">
          Checking your credit balance...
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {profile?.isGuest
            ? 'Guest accounts start with 50 credits (2 credits per question · resets after 12h only when balance reaches 0).'
            : 'Registered accounts start with 500 credits (2 credits per question).'}
        </p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7047EB] text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? <CursorClickLoader size="xs" tone="light" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Retry
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Close
            </button>
          )}
        </div>
      </div>
    );
  }

  const usageEntries = Object.entries(creditSummary.usageByFeature || {}).sort((a, b) => b[1] - a[1]);
  const isLow = creditSummary.balance <= 5;
  const isEmpty = creditSummary.balance === 0;

  return (
    <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FF914D] via-[#E83E8C] to-[#7047EB] text-white flex items-center justify-center shadow-md shrink-0">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {creditSummary.isGuest ? 'Guest Credits Available' : 'Credits Available'}
            </div>
            <div className="text-3xl font-extrabold text-[#10152B] dark:text-white tabular-nums tracking-tight">
              CREDITS AVAILABLE: {creditSummary.balance}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
          >
            {busy ? <CursorClickLoader size="xs" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Refresh
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Close credits"
            >
              <X className="w-3.5 h-3.5" />
              Close
            </button>
          )}
        </div>
      </div>

      {/* Insufficient credit banner */}
      {isEmpty && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {creditSummary.isGuest
                ? `Your guest credits are at 0. Automatic reset will restore credits after ${creditSummary.resetIntervalHours || 12}h has elapsed from the last reset (${remainingMs > 0 ? `eligible in ${formatCountdown(remainingMs)}` : 'refresh to claim reset'}).`
                : 'Your credit balance is 0. AI features are paused until your administrator adds credits to your account.'}
            </span>
          </div>
          {profile?.isGuest && (
            <button
              type="button"
              onClick={() => setRoute('auth')}
              className="rounded-lg bg-rose-600 text-white px-3 py-1.5 font-bold cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      )}

      {!isEmpty && isLow && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Low credit balance ({creditSummary.balance} left). Plan your AI tasks carefully or contact your admin.</span>
        </div>
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">Current Balance</div>
          <div className="mt-1 text-xl font-extrabold text-[#7047EB] dark:text-[#C4B5FD] tabular-nums">{creditSummary.balance}</div>
        </div>
        <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
            <TrendingDown className="w-3 h-3" /> Credits Used
          </div>
          <div className="mt-1 text-xl font-extrabold text-[#E83E8C] tabular-nums">{creditSummary.totalConsumed}</div>
        </div>
        <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-semibold text-slate-500">
            {creditSummary.isGuest ? 'Guest Reset Window' : 'Total Received'}
          </div>
          <div className="mt-1 text-sm font-extrabold text-[#10152B] dark:text-white tabular-nums flex items-center gap-1.5">
            {creditSummary.isGuest ? (
              <>
                <Clock className="w-3.5 h-3.5 text-[#19B8A6]" />
                <span>{remainingMs > 0 ? formatCountdown(remainingMs) : 'Window Elapsed'}</span>
              </>
            ) : (
              creditSummary.totalDistributed
            )}
          </div>
        </div>
      </div>

      {creditSummary.isGuest && (
        <div className="rounded-xl bg-[#19B8A6]/10 border border-[#19B8A6]/30 p-3 text-[11px] text-slate-700 dark:text-slate-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-[#19B8A6] shrink-0 mt-0.5" />
          <span>
            <strong>Conditional Guest Reset Rule:</strong> Guest credits reset to {creditSummary.totalDistributed} every{' '}
            {creditSummary.resetIntervalHours || 12} hours <strong>ONLY when remaining balance is exactly 0</strong>. If any credits remain after{' '}
            {creditSummary.resetIntervalHours || 12} hours, no reset occurs. Page refreshes never reset the server timer.
          </span>
        </div>
      )}

      {/* Feature-wise usage */}
      {usageEntries.length > 0 && (
        <div>
          <div className="text-xs font-extrabold text-[#10152B] dark:text-white mb-2">Feature-Wise Credit Usage</div>
          <div className="grid sm:grid-cols-2 gap-2">
            {usageEntries.map(([key, used]) => (
              <div key={key} className="flex items-center justify-between rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {creditSummary.featureLabels?.[key] || key}
                </span>
                <span className="font-extrabold text-[#E83E8C] tabular-nums shrink-0 ml-2">-{used}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent transaction history */}
      <div>
        <div className="text-xs font-extrabold text-[#10152B] dark:text-white mb-2 flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-[#7047EB]" />
          Recent Credit History
        </div>
        {!creditSummary.recentTransactions?.length ? (
          <p className="text-xs text-slate-500">No credit transactions recorded yet.</p>
        ) : (
          <div className="max-h-60 overflow-y-auto divide-y divide-[#E4E7F5] dark:divide-[#222B52] rounded-xl border border-[#E4E7F5] dark:border-[#222B52]">
            {creditSummary.recentTransactions.slice(0, 20).map((tx) => (
              <div key={tx.id} className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#10152B] dark:text-white truncate">{tx.note}</div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(tx.createdAt).toLocaleString()} · <span className="capitalize">{tx.status}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`font-extrabold tabular-nums ${
                      tx.amount > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : tx.amount < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">Bal: {tx.balanceAfter}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const CreditHeaderBadge: React.FC = () => {
  const { creditSummary, profile, refreshCredits } = useApp();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!profile) return null;
  const bal = creditSummary?.balance ?? 0;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) void refreshCredits();
            return next;
          });
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold border transition cursor-pointer shrink-0 tabular-nums ${
          bal === 0
            ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-900/30 dark:text-rose-200'
            : 'border-[#FF914D]/40 bg-[#FF914D]/12 text-[#C2410C] dark:border-[#FF914D]/40 dark:bg-[#FF914D]/20 dark:text-[#FDBA74] hover:bg-[#FF914D]/20'
        }`}
        title="View credit balance, feature usage, and history"
      >
        <Coins className="w-3.5 h-3.5 shrink-0" />
        <span>{creditSummary ? bal : '—'}</span>
        <span className="hidden sm:inline font-bold">credits</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Credits and usage"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-[#F5F6FC] dark:bg-[#0B0F21] shadow-2xl border border-[#E4E7F5] dark:border-[#222B52] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 bg-white dark:bg-[#131936] border-b border-[#E4E7F5] dark:border-[#222B52] shrink-0">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-[#FF914D]" />
                  <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">Credits & Usage</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/30 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 px-3.5 py-1.5 text-xs font-extrabold text-rose-700 dark:text-rose-200 cursor-pointer"
                  aria-label="Close credit panel"
                >
                  <X className="w-4 h-4" />
                  Close
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                <CreditBalanceCard />
              </div>
              <div className="px-5 py-3 bg-white dark:bg-[#131936] border-t border-[#E4E7F5] dark:border-[#222B52] flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#10152B] dark:bg-white text-white dark:text-[#10152B] px-5 py-2 text-xs font-extrabold hover:opacity-90 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Close Credits
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
