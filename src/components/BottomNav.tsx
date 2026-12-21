import React from 'react';
import { Home, Layers, Plus, TrendingUp, ListFilter } from 'lucide-react';

export type NavTab = 'home' | 'allocate' | 'invest' | 'ledger';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenQuickAdd: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenQuickAdd,
}) => {
  const navButton = (tab: NavTab, label: string, Icon: React.ComponentType<{ className?: string }>) => {
    const isActive = activeTab === tab;
    return (
      <button
        type="button"
        onClick={() => onSelectTab(tab)}
        aria-current={isActive ? 'page' : undefined}
        className={`pressable flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium ${
          isActive ? 'text-slate-950' : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="frosted-bar safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-900/10"
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-1 px-3 pt-1.5 pb-1">
        {navButton('home', 'Home', Home)}
        {navButton('allocate', 'Allocate', Layers)}

        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={onOpenQuickAdd}
            aria-label="Quick add expense or income"
            className="pressable flex h-12 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-md shadow-slate-900/20 hover:bg-slate-800"
          >
            <Plus className="h-6 w-6 stroke-[2.4]" />
          </button>
        </div>

        {navButton('invest', 'Invest', TrendingUp)}
        {navButton('ledger', 'Ledger', ListFilter)}
      </div>
    </nav>
  );
};
