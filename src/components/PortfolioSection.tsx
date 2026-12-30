import React, { useMemo, useState } from 'react';
import { Pencil, PieChart, Plus, TrendingDown, TrendingUp } from 'lucide-react';
import { formatINR, round2 } from '../lib/format';
import { InvestmentAsset, InvestmentFundingSource, PortfolioSummary } from '../types/finance';
import { MoneyText } from './MoneyText';

interface PortfolioSectionProps {
  portfolio: PortfolioSummary;
  assets: InvestmentAsset[];
  privacy: boolean;
  onOpenLogInvestment: (assetId?: string, funding?: InvestmentFundingSource) => void;
  onUpdateAssetValue: (assetId: string, manualValue?: number) => void;
}

export const PortfolioSection: React.FC<PortfolioSectionProps> = ({
  portfolio,
  assets,
  privacy,
  onOpenLogInvestment,
  onUpdateAssetValue,
}) => {
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [valueInput, setValueInput] = useState('');

  // Build pure-SVG Donut segments from actual holdings
  const donutSegments = useMemo(() => {
    const active = portfolio.holdings.filter((h) => h.currentValue > 0);
    const total = active.reduce((s, h) => s + h.currentValue, 0);
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return {
      total,
      radius,
      circumference,
      segments: active.map((h) => {
        const frac = total > 0 ? h.currentValue / total : 0;
        const dash = frac * circumference;
        const seg = {
          assetId: h.assetId,
          color: h.color,
          name: h.shortName,
          dash,
          offset,
          pct: round2(frac * 100),
          value: h.currentValue,
        };
        offset += dash;
        return seg;
      }),
    };
  }, [portfolio.holdings]);

  const maxTrendAmt = useMemo(
    () => Math.max(1, ...portfolio.monthlyTrend.map((m) => m.amount)),
    [portfolio.monthlyTrend]
  );

  const startEditValue = (assetId: string, current?: number) => {
    setEditingAssetId(assetId);
    setValueInput(current !== undefined && current > 0 ? String(current) : '');
  };

  const commitEditValue = (assetId: string) => {
    const trimmed = valueInput.trim();
    if (!trimmed) {
      onUpdateAssetValue(assetId, undefined);
    } else {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed >= 0) {
        onUpdateAssetValue(assetId, round2(parsed));
      }
    }
    setEditingAssetId(null);
  };

  const gainPositive = portfolio.totalUnrealizedGain >= 0;

  return (
    <div className="space-y-4">
      {/* Portfolio Hero Card */}
      <section className="frosted-card rounded-3xl p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
              <PieChart className="h-3 w-3" /> My Portfolio
            </div>
            <div className="mt-2 text-xs font-medium text-slate-500">Current Portfolio Value</div>
            <div className="display-balance mt-0.5 text-3xl font-bold text-slate-950">
              <MoneyText amount={portfolio.totalCurrentValue} privacyBlur={privacy} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-600">
                Invested:{' '}
                <strong className="text-slate-900">
                  <MoneyText amount={portfolio.totalPortfolioInvested} privacyBlur={privacy} />
                </strong>
              </span>
              {portfolio.totalUnrealizedGain !== 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    gainPositive
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {gainPositive ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {gainPositive ? '+' : ''}
                  <MoneyText amount={portfolio.totalUnrealizedGain} privacyBlur={privacy} /> (
                  {gainPositive ? '+' : ''}
                  {portfolio.totalGainPercent}%)
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenLogInvestment(undefined, 'external')}
            className="pressable inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add Extra
          </button>
        </div>

        {/* SVG Holdings Donut Breakdown */}
        <div className="mt-4 flex items-center gap-4 rounded-2xl bg-slate-50 p-3.5">
          <svg
            viewBox="0 0 112 112"
            className="h-24 w-24 shrink-0"
            role="img"
            aria-label="Portfolio holdings allocation chart"
          >
            <circle
              cx="56"
              cy="56"
              r={donutSegments.radius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="12"
            />
            {donutSegments.segments.map((seg) => (
              <circle
                key={seg.assetId}
                cx="56"
                cy="56"
                r={donutSegments.radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="12"
                strokeDasharray={`${seg.dash} ${donutSegments.circumference}`}
                strokeDashoffset={-seg.offset}
                strokeLinecap="butt"
                transform="rotate(-90 56 56)"
              />
            ))}
            <text
              x="56"
              y="54"
              textAnchor="middle"
              className="fill-slate-500 text-[9px] font-medium"
            >
              Holdings
            </text>
            <text
              x="56"
              y="66"
              textAnchor="middle"
              className="fill-slate-950 text-[12px] font-bold"
            >
              {donutSegments.segments.length}
            </text>
          </svg>

          <div className="min-w-0 flex-1 space-y-1.5">
            {donutSegments.segments.length === 0 ? (
              <div className="text-xs text-slate-500">
                No holdings logged yet. Tap <strong>+ Add Extra</strong> to record Mutual Funds, ETFs, or SIPs.
              </div>
            ) : (
              donutSegments.segments.map((seg) => (
                <div key={seg.assetId} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-1.5 text-slate-700">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate font-medium">{seg.name}</span>
                  </span>
                  <span className="tabular-nums shrink-0 font-semibold text-slate-950">
                    {seg.pct}%
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Asset Holdings Cards (Actual All-Time Invested + Manual Market Value) */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">Holdings Breakdown</h2>
            <p className="text-xs text-slate-500">
              All-time buys + optional manual market value from your broker
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {portfolio.holdings
            .filter((h) => h.allTimeInvested > 0 || h.hasManualValue || !h.isDeletedAsset)
            .map((h) => {
              const assetMeta = assets.find((a) => a.id === h.assetId);
              const isEditingVal = editingAssetId === h.assetId;
              const hGainPos = h.unrealizedGain >= 0;

              return (
                <div key={h.assetId} className="rounded-2xl bg-slate-50/90 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: h.color }}
                        />
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {h.name}
                        </span>
                        {h.isDeletedAsset && (
                          <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                            Archived
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Invested: <MoneyText amount={h.allTimeInvested} privacyBlur={privacy} />
                        {h.entryCount > 0 ? ` · ${h.entryCount} buy(s)` : ''}
                        {h.holdingSharePercent > 0 ? ` · ${h.holdingSharePercent}% share` : ''}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-sm font-bold text-slate-950">
                        <MoneyText amount={h.currentValue} privacyBlur={privacy} />
                      </div>
                      {h.hasManualValue && h.allTimeInvested > 0 ? (
                        <div
                          className={`text-[11px] font-semibold ${
                            hGainPos ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {hGainPos ? '+' : ''}
                          {h.gainPercent}%
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-500">
                          {h.hasManualValue ? 'Manual value' : 'At cost'}
                        </div>
                      )}
                    </div>
                  </div>

                  {isEditingVal ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitEditValue(h.assetId);
                      }}
                      className="mt-2 flex items-center gap-2 border-t border-slate-200/70 pt-2"
                    >
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={valueInput}
                        onChange={(e) => setValueInput(e.target.value)}
                        placeholder={`Current value (cost ${formatINR(h.allTimeInvested)})`}
                        aria-label={`Current market value for ${h.name}`}
                        className="min-h-[36px] flex-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                      />
                      <button
                        type="submit"
                        className="min-h-[36px] rounded-xl bg-slate-900 px-3 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingAssetId(null)}
                        className="min-h-[36px] rounded-xl bg-white px-2.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div className="mt-2 flex items-center gap-2 border-t border-slate-200/60 pt-2">
                      {!h.isDeletedAsset && (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenLogInvestment(h.assetId, 'external')}
                            className="pressable inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-white px-2 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200"
                          >
                            <Plus className="h-3 w-3" /> Buy
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditValue(h.assetId, assetMeta?.manualCurrentValue)}
                            className="pressable inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-white px-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200"
                          >
                            <Pencil className="h-3 w-3" /> Set Current Value
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </section>

      {/* Monthly Invested Trend Bars */}
      {portfolio.monthlyTrend.length > 0 && (
        <section className="frosted-card rounded-3xl p-4">
          <h2 className="text-sm font-semibold text-slate-950">Monthly Invested Trend</h2>
          <p className="mb-3 text-xs text-slate-500">Actual contributions across active &amp; archived cycles</p>
          <div className="space-y-2">
            {portfolio.monthlyTrend.map((m) => (
              <div key={m.periodKey} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{m.label}</span>
                  <span className="tabular-nums font-semibold text-slate-950">
                    <MoneyText amount={m.amount} privacyBlur={privacy} />
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                    style={{ width: `${Math.max(4, (m.amount / maxTrendAmt) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
