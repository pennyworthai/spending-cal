import { useEffect, useMemo, useState } from 'react';
import { Download, Eye, EyeOff, WifiOff } from 'lucide-react';
import { AllocateView } from './components/AllocateView';
import { BottomNav, NavTab } from './components/BottomNav';
import { HomeView } from './components/HomeView';
import { InvestView } from './components/InvestView';
import { LedgerView } from './components/LedgerView';
import { QuickAddSheet } from './components/QuickAddSheet';
import { closeCurrentCycleAndSweep, computeDashboardMetrics } from './lib/calculator';
import {
  createDefaultState,
  createSampleDemoState,
  loadState,
  saveState,
} from './lib/storage';
import {
  ExpenseBucket,
  ExpenseCategoryId,
  FinanceState,
  InvestmentAsset,
  PaydayChecklistState,
} from './types/finance';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [state, setState] = useState<FinanceState>(() => loadState());
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddMode, setQuickAddMode] = useState<'expense' | 'income'>('expense');
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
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
  }, []);

  const metrics = useMemo(() => computeDashboardMetrics(state), [state]);

  const openQuickAdd = (mode: 'expense' | 'income' = 'expense') => {
    setQuickAddMode(mode);
    setQuickAddOpen(true);
  };

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleAddExpense = (payload: {
    amount: number;
    title: string;
    categoryId: ExpenseCategoryId;
    bucket: ExpenseBucket;
    date: string;
  }) => {
    setState((prev) => ({
      ...prev,
      expenses: [
        {
          id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          amount: payload.amount,
          title: payload.title,
          categoryId: payload.categoryId,
          bucket: payload.bucket,
          date: payload.date,
          createdAt: new Date().toISOString(),
        },
        ...prev.expenses,
      ],
    }));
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
          id: `dep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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

  const handleDeleteExpense = (expenseId: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== expenseId),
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
            onLoadDemo={() => setState(createSampleDemoState())}
            onToggleBillPaid={handleToggleBillPaid}
            onToggleExpenseBucket={handleToggleExpenseBucket}
            onUpdateTargetEndDate={handleUpdateTargetEndDate}
          />
        )}

        {activeTab === 'allocate' && (
          <AllocateView
            state={state}
            metrics={metrics}
            onOpenAddIncome={() => openQuickAdd('income')}
            onToggleChecklistStep={handleToggleChecklistStep}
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
            onToggleExpenseBucket={handleToggleExpenseBucket}
            onDeleteExpense={handleDeleteExpense}
            onDeleteDeposit={handleDeleteDeposit}
            onAddFixedBill={handleAddFixedBill}
            onToggleBillPaid={handleToggleBillPaid}
            onDeleteBill={handleDeleteBill}
            onCloseCycleSweep={handleCloseCycleSweep}
            onImportState={(next) => setState(next)}
            onLoadDemo={() => setState(createSampleDemoState())}
            onResetAll={() => setState(createDefaultState())}
          />
        )}
      </main>

      {/* Persistent Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickAdd={() => openQuickAdd('expense')}
      />

      {/* Hybrid Expense + Income Quick-Add Bottom Sheet */}
      <QuickAddSheet
        open={quickAddOpen}
        initialMode={quickAddMode}
        onClose={() => setQuickAddOpen(false)}
        incomeStreams={state.incomeStreams}
        metrics={metrics}
        onAddExpense={handleAddExpense}
        onAddIncome={handleAddIncome}
      />
    </div>
  );
}

export default App;
