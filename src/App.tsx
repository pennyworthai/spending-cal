import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import { Cloud, CloudOff, Download, Eye, EyeOff, RefreshCw, WifiOff } from 'lucide-react';
import { AllocateView } from './components/AllocateView';
import { AuthGate, PinLockScreen } from './components/AuthGate';
import { BottomNav, NavTab } from './components/BottomNav';
import { BucketControlSheet } from './components/BucketControlSheet';
import { HomeView } from './components/HomeView';
import { InvestView } from './components/InvestView';
import { LedgerView } from './components/LedgerView';
import { NightlyCheckinSheet } from './components/NightlyCheckinSheet';
import { QuickAddMode, QuickAddSheet } from './components/QuickAddSheet';
import { closeCurrentCycleAndSweep, computeDashboardMetrics } from './lib/calculator';
import {
  clearAllCloudData,
  fetchCloudFinanceState,
  normalizeStateUuids,
  syncFinanceStateToCloud,
  verifyCloudMatch,
} from './lib/cloudSync';
import { ParsedStatementItem } from './lib/smsParser';
import { addDaysISO, generateUuid, round2, toLocalDateISO } from './lib/format';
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
  AllocationRuleConfig,
  BankAccountRecord,
  BankBalanceAnchor,
  BridgeSource,
  BucketAmounts,
  BucketKey,
  CloudVerificationReport,
  CycleInfo,
  EntryStatus,
  ExpenseBucket,
  ExpenseCategoryId,
  ExpenseEntry,
  FinanceState,
  FundingSource,
  IncomeDeposit,
  InvestmentAsset,
  InvestmentEntry,
  InvestmentFundingSource,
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
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const [pinEnabled, setPinEnabled] = useState(() => hasPinConfigured(storageScope));
  const [pinUnlocked, setPinUnlocked] = useState(() => !hasPinConfigured(storageScope));

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [todayStr, setTodayStr] = useState(() => toLocalDateISO());
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState<QuickAddMode>('expense');
  const [quickAddDate, setQuickAddDate] = useState<string | undefined>(undefined);
  const [quickAddFunding, setQuickAddFunding] = useState<FundingSource>('bank');
  const [quickAddAssetId, setQuickAddAssetId] = useState<string | undefined>(undefined);
  const [quickAddInvFunding, setQuickAddInvFunding] =
    useState<InvestmentFundingSource>('investment_pool');
  const [editingExpense, setEditingExpense] = useState<ExpenseEntry | null>(null);
  const [editingDeposit, setEditingDeposit] = useState<IncomeDeposit | null>(null);
  const [editingInvestment, setEditingInvestment] = useState<InvestmentEntry | null>(null);
  const [bucketSheetOpen, setBucketSheetOpen] = useState(false);
  const [bucketSheetTab, setBucketSheetTab] = useState<'bank' | 'rule' | 'transfer'>('bank');
  const [nightlyOpen, setNightlyOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const cloudHydratedRef = useRef(false);
  const pendingCloudSyncRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const queuedStateRef = useRef<FinanceState | null>(null);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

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
        queuedStateRef.current = targetState;
        setSyncStatus('offline');
        return;
      }
      if (syncInFlightRef.current) {
        queuedStateRef.current = targetState;
        return;
      }
      syncInFlightRef.current = true;
      queuedStateRef.current = null;
      setSyncStatus('syncing');
      try {
        await syncFinanceStateToCloud(sbClient, session.user.id, targetState);
        pendingCloudSyncRef.current = false;
        setLastSyncError(null);
        setSyncStatus('synced');
      } catch (err) {
        pendingCloudSyncRef.current = true;
        setLastSyncError(err instanceof Error ? err.message : 'Cloud sync failed.');
        setSyncStatus('error');
      } finally {
        syncInFlightRef.current = false;
        if (queuedStateRef.current && navigator.onLine) {
          const next = queuedStateRef.current;
          queuedStateRef.current = null;
          void performCloudSync(next);
        }
      }
    },
    [sbClient, session?.user]
  );

  const hydrateFromCloud = useCallback(async () => {
    if (!sbClient || !session?.user) return;
    const userId = session.user.id;
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
    try {
      const cloud = await fetchCloudFinanceState(sbClient, userId);
      if (cloud) {
        cloudHydratedRef.current = true;
        setState(cloud);
        saveState(cloud, userId);
        setLastSyncError(null);
        setSyncStatus('synced');
      } else {
        const localSeed = hasSavedState(userId)
          ? loadState(userId)
          : hasSavedState('local')
            ? loadState('local')
            : createDefaultState();
        const normalized = normalizeStateUuids(localSeed);
        await syncFinanceStateToCloud(sbClient, userId, normalized);
        cloudHydratedRef.current = true;
        setState(normalized);
        saveState(normalized, userId);
        setLastSyncError(null);
        setSyncStatus('synced');
      }
    } catch (err) {
      // NEVER mark cloudHydratedRef=true on fetch failure — prevents stale local state overwriting cloud rows
      pendingCloudSyncRef.current = false;
      setLastSyncError(err instanceof Error ? err.message : 'Could not load cloud data.');
      setSyncStatus(navigator.onLine ? 'error' : 'offline');
    }
  }, [sbClient, session?.user]);

  useEffect(() => {
    if (!sbClient || !session?.user) return;
    void hydrateFromCloud();
  }, [sbClient, session?.user, hydrateFromCloud]);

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

  useEffect(() => {
    const syncToday = () => {
      const nowIso = toLocalDateISO();
      setTodayStr((prev) => (prev === nowIso ? prev : nowIso));
    };

    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      1
    );
    const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const timer = window.setTimeout(syncToday, delayMs);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncToday();
      } else if (
        document.visibilityState === 'hidden' &&
        pendingCloudSyncRef.current &&
        sbClient &&
        session?.user &&
        navigator.onLine
      ) {
        void performCloudSync(latestStateRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [todayStr, sbClient, session?.user, performCloudSync]);

  const metrics = useMemo(() => computeDashboardMetrics(state, todayStr), [state, todayStr]);

  const clearEditingTargets = () => {
    setEditingExpense(null);
    setEditingDeposit(null);
    setEditingInvestment(null);
  };

  const openQuickAdd = (
    mode: QuickAddMode = 'expense',
    dateStr?: string,
    funding: FundingSource = 'bank'
  ) => {
    clearEditingTargets();
    setQuickAddMode(mode);
    setQuickAddDate(dateStr);
    setQuickAddFunding(funding);
    setQuickAddOpen(true);
  };

  const openLogInvestment = (
    assetId?: string,
    funding: InvestmentFundingSource = 'investment_pool'
  ) => {
    clearEditingTargets();
    setQuickAddAssetId(assetId);
    setQuickAddInvFunding(funding);
    setQuickAddMode('invest');
    setQuickAddDate(todayStr);
    setQuickAddOpen(true);
  };

  const openEditExpense = (expense: ExpenseEntry) => {
    clearEditingTargets();
    setEditingExpense(expense);
    setQuickAddMode('expense');
    setQuickAddDate(expense.date);
    setQuickAddFunding(expense.fundingSource ?? 'bank');
    setQuickAddOpen(true);
  };

  const openEditDeposit = (deposit: IncomeDeposit) => {
    clearEditingTargets();
    setEditingDeposit(deposit);
    setQuickAddMode('income');
    setQuickAddDate(deposit.date);
    setQuickAddOpen(true);
  };

  const openEditInvestment = (entry: InvestmentEntry) => {
    clearEditingTargets();
    setEditingInvestment(entry);
    setQuickAddMode('invest');
    setQuickAddDate(entry.date);
    setQuickAddOpen(true);
  };

  const openBucketControls = (tab: 'bank' | 'rule' | 'transfer' = 'bank') => {
    setBucketSheetTab(tab);
    setBucketSheetOpen(true);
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
    targetClosedCycleId?: string;
  }) => {
    const expId = generateUuid();
    const nowIso = new Date().toISOString();
    const funding = payload.fundingSource ?? 'bank';
    const status = payload.entryStatus ?? 'spent';
    const bridgeSource: BridgeSource | null =
      funding === 'credit_card'
        ? 'credit_card'
        : funding === 'emergency_bridge'
          ? 'emergency_shield'
          : null;

    const newExpense: ExpenseEntry = {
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
    };

    setState((prev) => {
      const nextBridges =
        bridgeSource && status === 'spent'
          ? [
              {
                id: generateUuid(),
                source: bridgeSource,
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

      if (payload.targetClosedCycleId) {
        const exists = prev.closedCycles.some((c) => c.id === payload.targetClosedCycleId);
        if (exists) {
          return {
            ...prev,
            closedCycles: prev.closedCycles.map((c) => {
              if (c.id !== payload.targetClosedCycleId) return c;
              const prevDetails = c.archivedDetails ?? { deposits: [], expenses: [] };
              const addNeeds =
                status === 'spent' && payload.bucket === 'needs' ? payload.amount : 0;
              const addEnjoy =
                status === 'spent' && payload.bucket === 'enjoyment' ? payload.amount : 0;
              return {
                ...c,
                spentNeeds: round2(c.spentNeeds + addNeeds),
                spentEnjoyment: round2(c.spentEnjoyment + addEnjoy),
                archivedDetails: {
                  ...prevDetails,
                  expenses: [newExpense, ...prevDetails.expenses],
                },
              };
            }),
            bridges: nextBridges,
          };
        }
      }

      return {
        ...prev,
        expenses: [newExpense, ...prev.expenses],
        bridges: nextBridges,
        noSpendDates:
          status === 'spent'
            ? (prev.noSpendDates ?? []).filter((d) => d !== payload.date)
            : prev.noSpendDates ?? [],
      };
    });
  };

  const handleUpdateExpense = (
    expenseId: string,
    payload: {
      amount: number;
      title: string;
      categoryId: ExpenseCategoryId;
      bucket: ExpenseBucket;
      date: string;
      entryStatus: EntryStatus;
      fundingSource: FundingSource;
      creditDueDate?: string;
    }
  ) => {
    const nowIso = new Date().toISOString();
    const funding = payload.fundingSource ?? 'bank';
    const status = payload.entryStatus ?? 'spent';
    const bridgeSource: BridgeSource | null =
      funding === 'credit_card'
        ? 'credit_card'
        : funding === 'emergency_bridge'
          ? 'emergency_shield'
          : null;

    setState((prev) => {
      const existingBridges = prev.bridges ?? [];
      const linkedBridge = existingBridges.find((b) => b.expenseId === expenseId);
      let nextBridges = existingBridges;

      if (bridgeSource && status === 'spent') {
        const dueDate = payload.creditDueDate || addDaysISO(payload.date, 30);
        if (linkedBridge) {
          nextBridges = existingBridges.map((b) =>
            b.expenseId === expenseId
              ? {
                  ...b,
                  source: bridgeSource,
                  label: payload.title,
                  amount: payload.amount,
                  borrowedDate: payload.date,
                  dueDate,
                }
              : b
          );
        } else {
          nextBridges = [
            {
              id: generateUuid(),
              source: bridgeSource,
              label: payload.title,
              amount: payload.amount,
              borrowedDate: payload.date,
              dueDate,
              repaid: false,
              expenseId,
              createdAt: nowIso,
            },
            ...existingBridges,
          ];
        }
      } else if (linkedBridge) {
        nextBridges = existingBridges.filter((b) => b.expenseId !== expenseId);
      }

      return {
        ...prev,
        expenses: prev.expenses.map((e) =>
          e.id === expenseId
            ? {
                ...e,
                amount: payload.amount,
                title: payload.title,
                categoryId: payload.categoryId,
                bucket: payload.bucket,
                date: payload.date,
                entryStatus: status,
                fundingSource: funding,
                creditDueDate: funding !== 'bank' ? payload.creditDueDate : undefined,
              }
            : e
        ),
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
    customSplit?: BucketAmounts;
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
          customSplit: payload.customSplit,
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

  const handleUpdateIncome = (
    depositId: string,
    payload: {
      amount: number;
      streamId: string;
      note: string;
      date: string;
      customSplit?: BucketAmounts;
    }
  ) => {
    setState((prev) => ({
      ...prev,
      deposits: prev.deposits.map((d) =>
        d.id === depositId
          ? {
              ...d,
              amount: payload.amount,
              streamId: payload.streamId,
              note: payload.note,
              date: payload.date,
              customSplit: payload.customSplit,
            }
          : d
      ),
    }));
  };

  const handleAddInvestment = (payload: {
    assetId: string;
    assetNameSnapshot: string;
    amount: number;
    date: string;
    note: string;
    fundingSource: InvestmentFundingSource;
  }) => {
    setState((prev) => ({
      ...prev,
      investmentEntries: [
        {
          id: generateUuid(),
          assetId: payload.assetId,
          assetNameSnapshot: payload.assetNameSnapshot,
          amount: payload.amount,
          date: payload.date,
          note: payload.note,
          fundingSource: payload.fundingSource,
          cycleId: prev.cycle.id,
          createdAt: new Date().toISOString(),
        },
        ...(prev.investmentEntries ?? []),
      ],
    }));
  };

  const handleUpdateInvestment = (
    entryId: string,
    payload: {
      assetId: string;
      assetNameSnapshot: string;
      amount: number;
      date: string;
      note: string;
      fundingSource: InvestmentFundingSource;
    }
  ) => {
    setState((prev) => ({
      ...prev,
      investmentEntries: (prev.investmentEntries ?? []).map((entry) =>
        entry.id === entryId ? { ...entry, ...payload } : entry
      ),
    }));
  };

  const handleDeleteInvestment = (entryId: string) => {
    setState((prev) => ({
      ...prev,
      investmentEntries: (prev.investmentEntries ?? []).filter((entry) => entry.id !== entryId),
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
      if (!target) return prev;
      const nowIso = new Date().toISOString();
      const effectiveDate = target.date > todayStr ? todayStr : target.date;
      const bridgeSource: BridgeSource | null =
        target.fundingSource === 'credit_card'
          ? 'credit_card'
          : target.fundingSource === 'emergency_bridge'
            ? 'emergency_shield'
            : null;
      const hasExistingBridge = (prev.bridges ?? []).some((b) => b.expenseId === target.id);
      const extraBridge =
        bridgeSource && !hasExistingBridge
          ? [
              {
                id: generateUuid(),
                source: bridgeSource,
                label: target.title,
                amount: target.amount,
                borrowedDate: effectiveDate,
                dueDate: target.creditDueDate || addDaysISO(effectiveDate, 30),
                repaid: false,
                expenseId: target.id,
                createdAt: nowIso,
              },
            ]
          : [];

      return {
        ...prev,
        expenses: prev.expenses.map((e) =>
          e.id === expenseId ? { ...e, entryStatus: 'spent', date: effectiveDate } : e
        ),
        bridges: [...extraBridge, ...(prev.bridges ?? [])],
        noSpendDates: (prev.noSpendDates ?? []).filter((d) => d !== effectiveDate),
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

  const handleUpdateBridge = (
    bridgeId: string,
    payload: {
      source: BridgeSource;
      label: string;
      amount: number;
      borrowedDate: string;
      dueDate: string;
    }
  ) => {
    setState((prev) => {
      const target = (prev.bridges ?? []).find((b) => b.id === bridgeId);
      const nextBridges = (prev.bridges ?? []).map((b) =>
        b.id === bridgeId ? { ...b, ...payload } : b
      );
      const nextExpenses =
        target?.expenseId
          ? prev.expenses.map((e) =>
              e.id === target.expenseId
                ? {
                    ...e,
                    title: payload.label,
                    amount: payload.amount,
                    date: payload.borrowedDate,
                    creditDueDate: payload.dueDate,
                  }
                : e
            )
          : prev.expenses;
      return { ...prev, bridges: nextBridges, expenses: nextExpenses };
    });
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

  const handleUpdateIncomeStream = (
    streamId: string,
    patch: { name?: string; color?: string; archived?: boolean }
  ) => {
    setState((prev) => ({
      ...prev,
      incomeStreams: prev.incomeStreams.map((s) =>
        s.id === streamId ? { ...s, ...patch } : s
      ),
    }));
  };

  const handleUpdateEmergencyConfig = (patch: {
    startingBalance?: number;
    monthlyNeedsBaseline?: number;
    targetMonths?: number;
  }) => {
    setState((prev) => ({
      ...prev,
      emergency: {
        ...prev.emergency,
        ...patch,
      },
    }));
  };

  const handleSaveBankAnchor = (anchor: BankBalanceAnchor | null) => {
    setState((prev) => ({ ...prev, bankBalanceAnchor: anchor }));
  };

  const handleSaveRuleConfig = (rule: AllocationRuleConfig) => {
    setState((prev) => ({ ...prev, ruleConfig: rule }));
  };

  const handleSaveBucketAdjustments = (adjustments: BucketAmounts) => {
    setState((prev) => ({ ...prev, bucketAdjustments: adjustments }));
  };

  const handleTransferBetweenBuckets = (
    from: BucketKey | 'external',
    to: BucketKey,
    amount: number
  ) => {
    setState((prev) => {
      const curr = prev.bucketAdjustments ?? {
        needs: 0,
        investment: 0,
        emergency: 0,
        enjoyment: 0,
      };
      const next: BucketAmounts = { ...curr };
      if (from !== 'external') {
        next[from] = round2(next[from] - amount);
      }
      next[to] = round2(next[to] + amount);
      return { ...prev, bucketAdjustments: next };
    });
  };

  const handleUpdateCumulativeInvested = (val: number) => {
    setState((prev) => ({ ...prev, cumulativeInvestedTotal: round2(Math.max(0, val)) }));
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

  const handleUpdateFixedBill = (
    billId: string,
    payload: { name: string; amount: number; dueDay: number }
  ) => {
    setState((prev) => ({
      ...prev,
      fixedBills: prev.fixedBills.map((b) =>
        b.id === billId ? { ...b, ...payload } : b
      ),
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

  const handleAddAccount = (payload: Omit<BankAccountRecord, 'id' | 'createdAt' | 'archived'>) => {
    setState((prev) => ({
      ...prev,
      accounts: [
        {
          id: generateUuid(),
          ...payload,
          archived: false,
          createdAt: new Date().toISOString(),
        },
        ...(prev.accounts ?? []),
      ],
    }));
  };

  const handleUpdateAccount = (id: string, patch: Partial<BankAccountRecord>) => {
    setState((prev) => ({
      ...prev,
      accounts: (prev.accounts ?? []).map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const handleDeleteAccount = (id: string) => {
    setState((prev) => ({
      ...prev,
      accounts: (prev.accounts ?? []).filter((a) => a.id !== id),
    }));
  };

  const handleImportParsedItem = (item: ParsedStatementItem) => {
    if (item.direction === 'credit') {
      const defaultStreamId =
        state.incomeStreams.find((s) => !s.archived)?.id ?? 'stream_freelance';
      handleAddIncome({
        amount: item.amount,
        streamId: defaultStreamId,
        note: item.title,
        date: item.date,
      });
    } else {
      handleAddExpense({
        amount: item.amount,
        title: item.title,
        categoryId: item.categoryId,
        bucket: item.bucket,
        date: item.date,
        entryStatus: item.date > todayStr ? 'planned' : 'spent',
        fundingSource: 'bank',
      });
    }
  };

  const handleVerifyCloud = useCallback(async (): Promise<CloudVerificationReport | null> => {
    if (!sbClient || !session?.user) return null;
    try {
      return await verifyCloudMatch(sbClient, session.user.id, latestStateRef.current);
    } catch (err) {
      setLastSyncError(err instanceof Error ? err.message : 'Cloud check failed.');
      setSyncStatus('error');
      return null;
    }
  }, [sbClient, session?.user]);

  const handleUpdateCycleInfo = (patch: Partial<CycleInfo>) => {
    setState((prev) => ({
      ...prev,
      cycle: {
        ...prev.cycle,
        ...patch,
      },
    }));
  };

  const handleCloseCycleSweep = () => {
    setState((prev) => closeCurrentCycleAndSweep(prev, undefined, todayStr));
  };

  const handleResetAll = async () => {
    const fresh = createDefaultState();
    setState(fresh);
    if (sbClient && session?.user) {
      try {
        await clearAllCloudData(sbClient, session.user.id);
        await performCloudSync(fresh);
      } catch (err) {
        setLastSyncError(err instanceof Error ? err.message : 'Failed to reset cloud data.');
        setSyncStatus('error');
      }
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
      <main className="mx-auto max-w-md px-4 pt-4 pb-32">
        {syncStatus === 'error' && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900"
          >
            <span className="truncate">
              Sync issue: {lastSyncError || 'Saved locally — tap Retry.'}
            </span>
            <button
              type="button"
              onClick={() =>
                void (cloudHydratedRef.current
                  ? performCloudSync(latestStateRef.current)
                  : hydrateFromCloud())
              }
              className="shrink-0 rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              Retry Sync
            </button>
          </div>
        )}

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
            onEditExpense={openEditExpense}
            onConfirmPlannedExpense={handleConfirmPlannedExpense}
            onDeleteExpense={handleDeleteExpense}
            onToggleNoSpendDate={handleToggleNoSpendDate}
            onMarkBridgeRepaid={handleToggleBridgeRepaid}
            onUpdateCycleInfo={handleUpdateCycleInfo}
            onOpenBucketControls={openBucketControls}
          />
        )}

        {activeTab === 'allocate' && (
          <AllocateView
            state={state}
            metrics={metrics}
            onOpenAddIncome={() => openQuickAdd('income')}
            onEditDeposit={openEditDeposit}
            onOpenRuleControls={() => openBucketControls('rule')}
            onToggleChecklistStep={handleToggleChecklistStep}
            onToggleBridgeRepaid={handleToggleBridgeRepaid}
            onDeleteDeposit={handleDeleteDeposit}
            onAddIncomeStream={handleAddIncomeStream}
            onUpdateIncomeStream={handleUpdateIncomeStream}
            onUpdateEmergencyConfig={handleUpdateEmergencyConfig}
          />
        )}

        {activeTab === 'invest' && (
          <InvestView
            state={state}
            metrics={metrics}
            onToggleAssetTransfer={handleToggleAssetTransfer}
            onUpdateInvestmentAssets={handleUpdateInvestmentAssets}
            onOpenLogInvestment={openLogInvestment}
            onEditInvestment={openEditInvestment}
            onDeleteInvestment={handleDeleteInvestment}
            onUpdateCumulativeInvested={handleUpdateCumulativeInvested}
            onOpenBucketControls={openBucketControls}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerView
            state={state}
            metrics={metrics}
            userEmail={session?.user?.email}
            syncStatus={syncStatus}
            lastSyncError={lastSyncError}
            pinEnabled={pinEnabled}
            onSyncNow={() =>
              void (cloudHydratedRef.current
                ? performCloudSync(latestStateRef.current)
                : hydrateFromCloud())
            }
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
            onEditExpense={openEditExpense}
            onEditDeposit={openEditDeposit}
            onEditInvestment={openEditInvestment}
            onDeleteInvestment={handleDeleteInvestment}
            onConfirmPlannedExpense={handleConfirmPlannedExpense}
            onDeleteExpense={handleDeleteExpense}
            onDeleteDeposit={handleDeleteDeposit}
            onAddBridge={handleAddBridge}
            onUpdateBridge={handleUpdateBridge}
            onToggleBridgeRepaid={handleToggleBridgeRepaid}
            onDeleteBridge={handleDeleteBridge}
            onAddFixedBill={handleAddFixedBill}
            onUpdateFixedBill={handleUpdateFixedBill}
            onToggleBillPaid={handleToggleBillPaid}
            onDeleteBill={handleDeleteBill}
            onCloseCycleSweep={handleCloseCycleSweep}
            onImportState={(next) => setState(normalizeStateUuids(next))}
            onAddAccount={handleAddAccount}
            onUpdateAccount={handleUpdateAccount}
            onDeleteAccount={handleDeleteAccount}
            onImportParsedItem={handleImportParsedItem}
            onVerifyCloud={session?.user ? handleVerifyCloud : undefined}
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

      {/* Hybrid Expense + Income + Invest Quick-Add Bottom Sheet */}
      <QuickAddSheet
        open={quickAddOpen}
        initialMode={quickAddMode}
        initialDate={quickAddDate}
        initialFundingSource={quickAddFunding}
        initialAssetId={quickAddAssetId}
        initialInvestmentFunding={quickAddInvFunding}
        editingExpense={editingExpense}
        editingDeposit={editingDeposit}
        editingInvestment={editingInvestment}
        activeCycleStartDate={state.cycle.startDate}
        activeCycleLabel={state.cycle.label}
        closedCycles={state.closedCycles}
        onClose={() => {
          setQuickAddOpen(false);
          clearEditingTargets();
        }}
        incomeStreams={state.incomeStreams}
        investmentAssets={state.investmentAssets}
        metrics={metrics}
        onAddExpense={handleAddExpense}
        onUpdateExpense={handleUpdateExpense}
        onAddIncome={handleAddIncome}
        onUpdateIncome={handleUpdateIncome}
        onAddInvestment={handleAddInvestment}
        onUpdateInvestment={handleUpdateInvestment}
      />

      {/* Manual Bank Balance, Split Rules & Bucket Transfer Sheet */}
      <BucketControlSheet
        open={bucketSheetOpen}
        initialTab={bucketSheetTab}
        onClose={() => setBucketSheetOpen(false)}
        metrics={metrics}
        bankBalanceAnchor={state.bankBalanceAnchor}
        onSaveBankAnchor={handleSaveBankAnchor}
        onSaveRuleConfig={handleSaveRuleConfig}
        onSaveBucketAdjustments={handleSaveBucketAdjustments}
        onTransferBetweenBuckets={handleTransferBetweenBuckets}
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
