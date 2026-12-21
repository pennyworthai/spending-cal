import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { Cloud, CloudOff, Download, Eye, EyeOff, RefreshCw, WifiOff } from 'lucide-react';
import { AllocateView } from './components/AllocateView';
import { AuthGate, PinLockScreen } from './components/AuthGate';
import { BottomNav, NavTab } from './components/BottomNav';
import { HomeView } from './components/HomeView';
import { InvestView } from './components/InvestView';
import { LedgerView } from './components/LedgerView';
import { NightlyCheckinSheet } from './components/NightlyCheckinSheet';
import { QuickAddSheet } from './components/QuickAddSheet';
import { closeCurrentCycleAndSweep, computeDashboardMetrics } from './lib/calculator';
import {
  clearAllCloudData,
  fetchCloudFinanceState,
  normalizeStateUuids,
  syncFinanceStateToCloud,
} from './lib/cloudSync';
import { addDaysISO, generateUuid } from './lib/format';
import {
  clearPinPasscode,
  hasPinConfigured,
  setPinPasscode,
  verifyPinPasscode,
} from './lib/pinLock';
import {
  createDefaultState,
  createSampleDemoState,
  hasSavedState,
  loadState,
  saveState,
} from './lib/storage';
import { refreshSupabaseClient, supabase as initialSupabase } from './lib/supabase';
import {
  BridgeSource,
  EntryStatus,
  ExpenseBucket,
  ExpenseCategoryId,
  FinanceState,
  FundingSource,
  InvestmentAsset,
  PaydayChecklistState,
} from './types/finance';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [sbClient, setSbClient] = useState(() => initialSupabase);
  const [session, setSession] = useState<Session | null>(null);
  const [authChecking, setAuthChecking] = useState(() => Boolean(initialSupabase));
  const [bypassAuthLocal, setBypassAuthLocal] = useState(false);

  const storageScope = session?.user?.id ?? 'local';
  const [state, setState] = useState<FinanceState>(() => loadState(storageScope));
  const [syncStatus, setSyncStatus] = useState<
    'local' | 'synced' | 'syncing' | 'offline' | 'error'
  >(() => (initialSupabase ? 'syncing' : 'local'));

  const [pinEnabled, setPinEnabled] = useState(() => hasPinConfigured(storageScope));
  const [pinUnlocked, setPinUnlocked] = useState(() => !hasPinConfigured(storageScope));

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState<'expense' | 'income'>('expense');
  const [quickAddDate, setQuickAddDate] = useState<string | undefined>(undefined);
  const [quickAddFunding, setQuickAddFunding] = useState<FundingSource>('bank');
  const [nightlyOpen, setNightlyOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const cloudHydratedRef = useRef(false);
  const pendingCloudSyncRef = useRef(false);

  useEffect(() => {
    if (!sbClient) {
      setAuthChecking(false);
      setSession(null);
      setSyncStatus('local');
      return;
    }

    let mounted = true;
    setAuthChecking(true);

    sbClient.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setAuthChecking(false);
      })
      .catch(() => {
        if (!mounted) return;
        setAuthChecking(false);
      });

    const {
      data: { subscription },
    } = sbClient.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setAuthChecking(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [sbClient]);

  useEffect(() => {
    const scope = session?.user?.id ?? 'local';
    setState(loadState(scope));
    const hasPin = hasPinConfigured(scope);
    setPinEnabled(hasPin);
    setPinUnlocked(!hasPin);
    cloudHydratedRef.current = false;
  }, [session?.user?.id]);

  const performCloudSync = useCallback(
    async (targetState: FinanceState) => {
      if (!sbClient || !session?.user) return;
      if (!navigator.onLine) {
        pendingCloudSyncRef.current = true;
        setSyncStatus('offline');
        return;
      }
      setSyncStatus('syncing');
      try {
        await syncFinanceStateToCloud(sbClient, session.user.id, targetState);
        pendingCloudSyncRef.current = false;
        setSyncStatus('synced');
      } catch {
        pendingCloudSyncRef.current = true;
        setSyncStatus('error');
      }
    },
    [sbClient, session?.user]
  );

  useEffect(() => {
    if (!sbClient || !session?.user) return;
    let active = true;
    const userId = session.user.id;

    (async () => {
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      try {
        const cloud = await fetchCloudFinanceState(sbClient, userId);
        if (!active) return;

        if (cloud) {
          cloudHydratedRef.current = true;
          setState(cloud);
          saveState(cloud, userId);
          setSyncStatus('synced');
        } else {
          const localSeed = hasSavedState(userId)
            ? loadState(userId)
            : hasSavedState('local')
              ? loadState('local')
              : createDefaultState();
          const normalized = normalizeStateUuids(localSeed);
          await syncFinanceStateToCloud(sbClient, userId, normalized);
          if (!active) return;
          cloudHydratedRef.current = true;
          setState(normalized);
          saveState(normalized, userId);
          setSyncStatus('synced');
        }
      } catch {
        if (!active) return;
        cloudHydratedRef.current = true;
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
      }
    })();

    return () => {
      active = false;
    };
  }, [sbClient, session?.user]);

  useEffect(() => {
    saveState(state, storageScope);

    if (!sbClient || !session?.user || !cloudHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void performCloudSync(state);
    }, 550);

    return () => window.clearTimeout(timer);
  }, [state, storageScope, sbClient, session?.user, performCloudSync]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      if (pendingCloudSyncRef.current && sbClient && session?.user) {
        void performCloudSync(loadState(session.user.id));
      }
    };
    const handleOffline = () => {
      setIsOffline(true);
      if (sbClient && session?.user) setSyncStatus('offline');
    };
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, [sbClient, session?.user, performCloudSync]);

  const metrics = useMemo(() => computeDashboardMetrics(state), [state]);

  const openQuickAdd = (
    mode: 'expense' | 'income' = 'expense',
    dateStr?: string,
    funding: FundingSource = 'bank'
  ) => {
    setQuickAddMode(mode);
    setQuickAddDate(dateStr);
    setQuickAddFunding(funding);
    setQuickAddOpen(true);
  };

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleSignOut = async () => {
    if (sbClient) {
      await sbClient.auth.signOut();
    }
    setSession(null);
    setBypassAuthLocal(false);
  };

  const handleAddExpense = (payload: {
    amount: number;
    title: string;
    categoryId: ExpenseCategoryId;
    bucket: ExpenseBucket;
    date: string;
    entryStatus?: EntryStatus;
    fundingSource?: FundingSource;
    creditDueDate?: string;
  }) => {
    const expId = generateUuid();
    const nowIso = new Date().toISOString();
    const funding = payload.fundingSource ?? 'bank';
    const status = payload.entryStatus ?? 'spent';

    setState((prev) => {
      const nextBridges =
        funding === 'credit_card' && status === 'spent'
          ? [
              {
                id: generateUuid(),
                source: 'credit_card' as BridgeSource,
                label: payload.title,
                amount: payload.amount,
                borrowedDate: payload.date,
                dueDate: payload.creditDueDate || addDaysISO(payload.date, 30),
                repaid: false,
                expenseId: expId,
                createdAt: nowIso,
              },
              ...(prev.bridges ?? []),
            ]
          : prev.bridges ?? [];

      return {
        ...prev,
        expenses: [
          {
            id: expId,
            amount: payload.amount,
            title: payload.title,
            categoryId: payload.categoryId,
            bucket: payload.bucket,
            date: payload.date,
            entryStatus: status,
            fundingSource: funding,
            creditDueDate: payload.creditDueDate,
            createdAt: nowIso,
          },
          ...prev.expenses,
        ],
        bridges: nextBridges,
        noSpendDates:
          status === 'spent'
            ? (prev.noSpendDates ?? []).filter((d) => d !== payload.date)
            : prev.noSpendDates ?? [],
      };
    });
  };

  const handleAddIncome = (payload: {
    amount: number;
    streamId: string;
    note: string;
    date: string;
  }) => {
    setState((prev) => ({
      ...prev,
      deposits: [
        {
          id: generateUuid(),
          streamId: payload.streamId,
          amount: payload.amount,
          note: payload.note,
          date: payload.date,
          createdAt: new Date().toISOString(),
          checklistDone: {
            investment: false,
            emergency: false,
            needs: false,
            enjoyment: false,
          },
        },
        ...prev.deposits,
      ],
    }));
  };

  const handleToggleExpenseBucket = (expenseId: string, nextBucket: ExpenseBucket) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) =>
        e.id === expenseId ? { ...e, bucket: nextBucket } : e
      ),
    }));
  };

  const handleConfirmPlannedExpense = (expenseId: string) => {
    setState((prev) => {
      const target = prev.expenses.find((e) => e.id === expenseId);
      const nowIso = new Date().toISOString();
      const extraBridge =
        target && target.fundingSource === 'credit_card'
          ? [
              {
                id: generateUuid(),
                source: 'credit_card' as BridgeSource,
                label: target.title,
                amount: target.amount,
                borrowedDate: target.date,
                dueDate: target.creditDueDate || addDaysISO(target.date, 30),
                repaid: false,
                expenseId: target.id,
                createdAt: nowIso,
              },
            ]
          : [];

      return {
        ...prev,
        expenses: prev.expenses.map((e) =>
          e.id === expenseId ? { ...e, entryStatus: 'spent' } : e
        ),
        bridges: [...extraBridge, ...(prev.bridges ?? [])],
      };
    });
  };

  const handleDeleteExpense = (expenseId: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== expenseId),
      bridges: (prev.bridges ?? []).filter((b) => b.expenseId !== expenseId),
    }));
  };

  const handleDeleteDeposit = (depositId: string) => {
    setState((prev) => ({
      ...prev,
      deposits: prev.deposits.filter((d) => d.id !== depositId),
    }));
  };

  const handleToggleChecklistStep = (
    depositId: string,
    step: keyof PaydayChecklistState
  ) => {
    setState((prev) => ({
      ...prev,
      deposits: prev.deposits.map((d) =>
        d.id === depositId
          ? {
              ...d,
              checklistDone: {
                ...d.checklistDone,
                [step]: !d.checklistDone[step],
              },
            }
          : d
      ),
    }));
  };

  const handleToggleNoSpendDate = (dateStr: string) => {
    setState((prev) => {
      const current = prev.noSpendDates ?? [];
      const exists = current.includes(dateStr);
      return {
        ...prev,
        noSpendDates: exists ? current.filter((d) => d !== dateStr) : [...current, dateStr],
      };
    });
  };

  const handleCompleteCheckin = (reconciledActualBalance?: number, leakDetected?: number) => {
    setState((prev) => ({
      ...prev,
      dailyCheckins: {
        ...(prev.dailyCheckins ?? {}),
        [metrics.todayDate]: {
          completedAt: new Date().toISOString(),
          reconciledActualBalance,
          leakDetected,
        },
      },
    }));
  };

  const handleAddBridge = (payload: {
    source: BridgeSource;
    label: string;
    amount: number;
    borrowedDate: string;
    dueDate: string;
  }) => {
    setState((prev) => ({
      ...prev,
      bridges: [
        {
          id: generateUuid(),
          source: payload.source,
          label: payload.label,
          amount: payload.amount,
          borrowedDate: payload.borrowedDate,
          dueDate: payload.dueDate,
          repaid: false,
          createdAt: new Date().toISOString(),
        },
        ...(prev.bridges ?? []),
      ],
    }));
  };

  const handleToggleBridgeRepaid = (bridgeId: string) => {
    setState((prev) => ({
      ...prev,
      bridges: (prev.bridges ?? []).map((b) =>
        b.id === bridgeId
          ? {
              ...b,
              repaid: !b.repaid,
              repaidAt: !b.repaid ? new Date().toISOString() : undefined,
            }
          : b
      ),
    }));
  };

  const handleDeleteBridge = (bridgeId: string) => {
    setState((prev) => ({
      ...prev,
      bridges: (prev.bridges ?? []).filter((b) => b.id !== bridgeId),
    }));
  };

  const handleAddIncomeStream = (name: string) => {
    const palette = ['#1D4ED8', '#047857', '#6D28D9', '#B45309', '#BE123C', '#0F766E'];
    setState((prev) => ({
      ...prev,
      incomeStreams: [
        ...prev.incomeStreams,
        {
          id: `stream_${Date.now()}`,
          name,
          color: palette[prev.incomeStreams.length % palette.length],
        },
      ],
    }));
  };

  const handleUpdateEmergencyConfig = (patch: {
    startingBalance?: number;
    monthlyNeedsBaseline?: number;
  }) => {
    setState((prev) => ({
      ...prev,
      emergency: {
        ...prev.emergency,
        ...patch,
      },
    }));
  };

  const handleToggleAssetTransfer = (assetId: string, targetAmount: number) => {
    setState((prev) => {
      const current = prev.investmentTransfers[assetId];
      const nextCompleted = !current?.completed;
      return {
        ...prev,
        investmentTransfers: {
          ...prev.investmentTransfers,
          [assetId]: {
            completed: nextCompleted,
            actualAmount: nextCompleted ? targetAmount : 0,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
  };

  const handleUpdateInvestmentAssets = (assets: InvestmentAsset[]) => {
    setState((prev) => ({
      ...prev,
      investmentAssets: assets,
    }));
  };

  const handleUpdateSettings = (patch: Partial<FinanceState['settings']>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  };

  const handleAddFixedBill = (payload: { name: string; amount: number; dueDay: number }) => {
    setState((prev) => ({
      ...prev,
      fixedBills: [
        ...prev.fixedBills,
        {
          id: `bill_${Date.now()}`,
          name: payload.name,
          amount: payload.amount,
          dueDay: payload.dueDay,
          paidInCycle: false,
          active: true,
        },
      ],
    }));
  };

  const handleToggleBillPaid = (billId: string) => {
    setState((prev) => ({
      ...prev,
      fixedBills: prev.fixedBills.map((b) =>
        b.id === billId ? { ...b, paidInCycle: !b.paidInCycle } : b
      ),
    }));
  };

  const handleDeleteBill = (billId: string) => {
    setState((prev) => ({
      ...prev,
      fixedBills: prev.fixedBills.filter((b) => b.id !== billId),
    }));
  };

  const handleUpdateTargetEndDate = (nextDate: string) => {
    if (!nextDate) return;
    setState((prev) => ({
      ...prev,
      cycle: {
        ...prev.cycle,
        targetEndDate: nextDate,
      },
    }));
  };

  const handleCloseCycleSweep = () => {
    setState((prev) => closeCurrentCycleAndSweep(prev));
  };

  const handleResetAll = async () => {
    const fresh = createDefaultState();
    setState(fresh);
    if (sbClient && session?.user) {
      await clearAllCloudData(sbClient, session.user.id);
      await performCloudSync(fresh);
    }
  };

  if (authChecking) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F5F7] px-4">
        <div className="frosted-card flex items-center gap-3 rounded-2xl px-5 py-4 text-sm font-medium text-slate-700">
          <RefreshCw className="h-4 w-4 animate-spin text-slate-900" />
          Securing session...
        </div>
      </div>
    );
  }

  if (sbClient && !session) {
    return (
      <AuthGate
        client={sbClient}
        onConfiguredClient={() => setSbClient(refreshSupabaseClient())}
      />
    );
  }

  if (!sbClient && !bypassAuthLocal) {
    return (
      <AuthGate
        client={null}
        onConfiguredClient={() => setSbClient(refreshSupabaseClient())}
        onContinueLocal={() => setBypassAuthLocal(true)}
      />
    );
  }

  if (pinEnabled && !pinUnlocked) {
    return (
      <PinLockScreen
        onUnlock={async (pin) => {
          const ok = await verifyPinPasscode(pin, storageScope);
          if (ok) setPinUnlocked(true);
          return ok;
        }}
        onSignOut={session ? handleSignOut : undefined}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#F4F5F7] text-slate-950">
      {/* Frosted Top Navigation */}
      <header className="frosted-bar safe-top sticky top-0 z-20 border-b border-slate-900/10">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-950">RupeeFlow</h1>
              <span className="rounded-full bg-slate-900/5 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {metrics.activeRuleRatios.needs}·{metrics.activeRuleRatios.investment}·
                {metrics.activeRuleRatios.emergency}·{metrics.activeRuleRatios.enjoyment}
              </span>
              {syncStatus === 'synced' && (
                <span
                  title="Cloud synced"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800"
                >
                  <Cloud className="h-3 w-3" /> Synced
                </span>
              )}
              {syncStatus === 'syncing' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  <RefreshCw className="h-3 w-3 animate-spin" /> Syncing
                </span>
              )}
              {syncStatus === 'error' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                  <CloudOff className="h-3 w-3" /> Retry
                </span>
              )}
              {isOffline && (
                <span
                  title="Offline ready — changes saved on device"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                >
                  <WifiOff className="h-3 w-3" /> Offline
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="pressable inline-flex min-h-[40px] items-center gap-1 rounded-full bg-slate-900 px-3 text-xs font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5" /> Install
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({ privacyBlur: !state.settings.privacyBlur })
              }
              aria-label={
                state.settings.privacyBlur ? 'Show balances' : 'Hide balances for privacy'
              }
              aria-pressed={state.settings.privacyBlur}
              className="pressable flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-slate-700 ring-1 ring-slate-900/10 hover:bg-white"
            >
              {state.settings.privacyBlur ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-md px-4 pt-4 pb-28">
        {activeTab === 'home' && (
          <HomeView
            state={state}
            metrics={metrics}
            onNavigate={setActiveTab}
            onOpenQuickAdd={openQuickAdd}
            onOpenNightlyCheckin={() => setNightlyOpen(true)}
            onLoadDemo={() => setState(createSampleDemoState())}
            onToggleBillPaid={handleToggleBillPaid}
            onToggleExpenseBucket={handleToggleExpenseBucket}
            onConfirmPlannedExpense={handleConfirmPlannedExpense}
            onDeleteExpense={handleDeleteExpense}
            onToggleNoSpendDate={handleToggleNoSpendDate}
            onMarkBridgeRepaid={handleToggleBridgeRepaid}
            onUpdateTargetEndDate={handleUpdateTargetEndDate}
          />
        )}

        {activeTab === 'allocate' && (
          <AllocateView
            state={state}
            metrics={metrics}
            onOpenAddIncome={() => openQuickAdd('income')}
            onToggleChecklistStep={handleToggleChecklistStep}
            onToggleBridgeRepaid={handleToggleBridgeRepaid}
            onDeleteDeposit={handleDeleteDeposit}
            onAddIncomeStream={handleAddIncomeStream}
            onUpdateEmergencyConfig={handleUpdateEmergencyConfig}
          />
        )}

        {activeTab === 'invest' && (
          <InvestView
            state={state}
            metrics={metrics}
            onToggleAssetTransfer={handleToggleAssetTransfer}
            onUpdateInvestmentAssets={handleUpdateInvestmentAssets}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerView
            state={state}
            metrics={metrics}
            userEmail={session?.user?.email}
            syncStatus={syncStatus}
            pinEnabled={pinEnabled}
            onSyncNow={() => void performCloudSync(state)}
            onSignOut={() => void handleSignOut()}
            onSetPin={async (pin) => {
              await setPinPasscode(pin, storageScope);
              setPinEnabled(true);
              setPinUnlocked(true);
            }}
            onClearPin={() => {
              clearPinPasscode(storageScope);
              setPinEnabled(false);
            }}
            onLockNow={() => setPinUnlocked(false)}
            onToggleExpenseBucket={handleToggleExpenseBucket}
            onConfirmPlannedExpense={handleConfirmPlannedExpense}
            onDeleteExpense={handleDeleteExpense}
            onDeleteDeposit={handleDeleteDeposit}
            onAddBridge={handleAddBridge}
            onToggleBridgeRepaid={handleToggleBridgeRepaid}
            onDeleteBridge={handleDeleteBridge}
            onAddFixedBill={handleAddFixedBill}
            onToggleBillPaid={handleToggleBillPaid}
            onDeleteBill={handleDeleteBill}
            onCloseCycleSweep={handleCloseCycleSweep}
            onImportState={(next) => setState(normalizeStateUuids(next))}
            onLoadDemo={() => setState(createSampleDemoState())}
            onResetAll={() => void handleResetAll()}
          />
        )}
      </main>

      {/* Persistent Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickAdd={() => openQuickAdd('expense', metrics.todayDate)}
      />

      {/* Hybrid Expense + Income Quick-Add Bottom Sheet */}
      <QuickAddSheet
        open={quickAddOpen}
        initialMode={quickAddMode}
        initialDate={quickAddDate}
        initialFundingSource={quickAddFunding}
        onClose={() => setQuickAddOpen(false)}
        incomeStreams={state.incomeStreams}
        metrics={metrics}
        onAddExpense={handleAddExpense}
        onAddIncome={handleAddIncome}
      />

      {/* Nightly Bedtime Check-In & Balance Reconciliation Sheet */}
      <NightlyCheckinSheet
        open={nightlyOpen}
        onClose={() => setNightlyOpen(false)}
        metrics={metrics}
        isTodayNoSpend={(state.noSpendDates ?? []).includes(metrics.todayDate)}
        alreadyCheckedIn={Boolean(state.dailyCheckins?.[metrics.todayDate])}
        onToggleNoSpendToday={() => handleToggleNoSpendDate(metrics.todayDate)}
        onOpenQuickAddForDate={(dateStr) => openQuickAdd('expense', dateStr)}
        onLogUntrackedLeak={(payload) =>
          handleAddExpense({
            ...payload,
            entryStatus: 'spent',
            fundingSource: 'bank',
          })
        }
        onCompleteCheckin={handleCompleteCheckin}
      />
    </div>
  );
}

export default App;
