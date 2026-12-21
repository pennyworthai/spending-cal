import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { calculateCompoundProjection } from '../lib/compound';
import { formatCompactINR, round2 } from '../lib/format';
import { DashboardMetrics, FinanceState, InvestmentAsset } from '../types/finance';
import { MoneyText } from './MoneyText';

interface InvestViewProps {
  state: FinanceState;
  metrics: DashboardMetrics;
  onToggleAssetTransfer: (assetId: string, targetAmount: number) => void;
  onUpdateInvestmentAssets: (assets: InvestmentAsset[]) => void;
  onUpdateSettings: (patch: Partial<FinanceState['settings']>) => void;
}

export const InvestView: React.FC<InvestViewProps> = ({
  state,
  metrics,
  onToggleAssetTransfer,
  onUpdateInvestmentAssets,
  onUpdateSettings,
}) => {
  const privacy = state.settings.privacyBlur;
  const [editingSplits, setEditingSplits] = useState(false);
  const [newAssetName, setNewAssetName] = useState('');

  // Compound Projector Controls
  const defaultPace = useMemo(() => {
    if (metrics.allocatedInvestmentTotal > 0) return Math.round(metrics.allocatedInvestmentTotal);
    return Math.round(state.emergency.monthlyNeedsBaseline * 0.5); // equivalent to 25% of 2x needs
  }, [metrics.allocatedInvestmentTotal, state.emergency.monthlyNeedsBaseline]);

  const [monthlySip, setMonthlySip] = useState<number>(defaultPace || 15000);
  const [preview40Boost, setPreview40Boost] = useState(false);
  const [cagr, setCagr] = useState<number>(metrics.blendedExpectedCagr || 12);
  const [years, setYears] = useState<5 | 10 | 20 | 30>(state.settings.defaultProjectionYears);
  const [stepUp, setStepUp] = useState<number>(state.settings.defaultStepUpPercent);

  useEffect(() => {
    if (metrics.allocatedInvestmentTotal > 0) {
      setMonthlySip(Math.round(metrics.allocatedInvestmentTotal));
    }
  }, [metrics.allocatedInvestmentTotal]);

  const effectiveMonthlySip = useMemo(() => {
    if (!preview40Boost) return monthlySip;
    // If current is 25% (or already 40%), show 40% equivalent
    return metrics.isEmergencyFunded ? monthlySip : Math.round(monthlySip * (40 / 25));
  }, [monthlySip, preview40Boost, metrics.isEmergencyFunded]);

  const startingCorpus = round2(
    state.settings.existingPortfolioBalance + state.cumulativeInvestedTotal
  );

  const projectionPoints = useMemo(
    () =>
      calculateCompoundProjection({
        monthlyContribution: effectiveMonthlySip,
        annualReturnPercent: cagr,
        years,
        annualStepUpPercent: stepUp,
        startingCorpus,
      }),
    [effectiveMonthlySip, cagr, years, stepUp, startingCorpus]
  );

  const finalPoint = projectionPoints[projectionPoints.length - 1];

  const handlePercentChange = (assetId: string, nextVal: number) => {
    const safeVal = Math.max(0, Math.min(100, round2(nextVal)));
    onUpdateInvestmentAssets(
      state.investmentAssets.map((a) => (a.id === assetId ? { ...a, percent: safeVal } : a))
    );
  };

  const handleAutoBalance = () => {
    const total = state.investmentAssets.reduce((s, a) => s + a.percent, 0);
    if (total <= 0) {
      const equal = round2(100 / state.investmentAssets.length);
      onUpdateInvestmentAssets(
        state.investmentAssets.map((a, idx) => ({
          ...a,
          percent:
            idx === state.investmentAssets.length - 1
              ? round2(100 - equal * (state.investmentAssets.length - 1))
              : equal,
        }))
      );
      return;
    }
    let running = 0;
    const normalized = state.investmentAssets.map((a, idx) => {
      const isLast = idx === state.investmentAssets.length - 1;
      const pct = isLast ? round2(100 - running) : round2((a.percent / total) * 100);
      running = round2(running + pct);
      return { ...a, percent: pct };
    });
    onUpdateInvestmentAssets(normalized);
  };

  const handleAddCustomAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetName.trim()) return;
    const palette = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DB2777'];
    const newAsset: InvestmentAsset = {
      id: `asset_${Date.now()}`,
      name: newAssetName.trim(),
      shortName: newAssetName.trim().slice(0, 14),
      percent: 0,
      expectedCagr: 12,
      color: palette[state.investmentAssets.length % palette.length],
    };
    onUpdateInvestmentAssets([...state.investmentAssets, newAsset]);
    setNewAssetName('');
  };

  // Build crisp SVG paths for Area Chart
  const svgChart = useMemo(() => {
    const width = 340;
    const height = 148;
    const padX = 10;
    const padY = 14;
    const maxVal = Math.max(1, ...projectionPoints.map((p) => p.totalValue));
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const coords = projectionPoints.map((pt, idx) => {
      const x = padX + (idx / Math.max(1, projectionPoints.length - 1)) * innerW;
      const yVal = padY + innerH - (pt.totalValue / maxVal) * innerH;
      const yContrib = padY + innerH - (pt.totalContributed / maxVal) * innerH;
      return { x, yVal, yContrib };
    });

    const valueLine = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.yVal.toFixed(1)}`).join(' ');
    const contribLine = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.yContrib.toFixed(1)}`)
      .join(' ');
    const areaPath = `${valueLine} L${coords[coords.length - 1].x.toFixed(1)},${(padY + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padY + innerH).toFixed(1)} Z`;

    return { width, height, valueLine, contribLine, areaPath, last: coords[coords.length - 1] };
  }, [projectionPoints]);

  return (
    <div className="space-y-4">
      {/* Header Summary */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-start justify-between">
          <div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              {metrics.activeRuleRatios.investment}% Investment Allocation
            </span>
            <div className="display-balance mt-2 text-3xl font-bold text-slate-950">
              <MoneyText amount={metrics.allocatedInvestmentTotal} privacyBlur={privacy} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              25% base (<MoneyText amount={metrics.allocatedInvestmentBase} privacyBlur={privacy} />)
              {metrics.allocatedInvestmentOverflow > 0 && (
                <>
                  {' '}
                  +{' '}
                  <span className="font-semibold text-emerald-700">
                    <MoneyText amount={metrics.allocatedInvestmentOverflow} privacyBlur={privacy} /> overflow
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 px-3 py-2 text-right">
            <div className="text-[11px] text-slate-500">Tracked Corpus</div>
            <div className="text-sm font-bold text-slate-900">
              <MoneyText amount={startingCorpus} compact privacyBlur={privacy} />
            </div>
          </div>
        </div>
      </section>

      {/* 5-Asset Sub-Split & Monthly Transfer Checklist */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-950">
              Asset Sub-Splits & Transfers
            </h2>
            <p className="text-xs text-slate-500">
              Tap an asset once you execute the SIP / buy order
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditingSplits((v) => !v)}
            className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-700"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {editingSplits ? 'Done' : 'Edit %'}
          </button>
        </div>

        {Math.abs(metrics.assetSplitSumPercent - 100) > 0.05 && (
          <div className="mb-3 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span>Sub-splits currently total {metrics.assetSplitSumPercent}% (should be 100%)</span>
            <button
              type="button"
              onClick={handleAutoBalance}
              className="pressable inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-amber-700 px-2.5 font-semibold text-white"
            >
              <RefreshCw className="h-3 w-3" /> Fix to 100%
            </button>
          </div>
        )}

        <div className="space-y-2.5">
          {metrics.assetAllocations.map(({ asset, targetAmount, completed }) => (
            <div
              key={asset.id}
              className={`rounded-2xl border p-3 transition-colors ${
                completed
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-slate-200/80 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onToggleAssetTransfer(asset.id, targetAmount)}
                  className="pressable flex min-h-[44px] flex-1 items-center gap-2.5 text-left"
                >
                  {completed ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-slate-300" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {asset.name}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ backgroundColor: asset.color }}
                      />
                      <span>{asset.percent}% of Invest</span>
                      <span>·</span>
                      <span>~{asset.expectedCagr}% p.a.</span>
                    </div>
                  </div>
                </button>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-950">
                    <MoneyText amount={targetAmount} privacyBlur={privacy} />
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">
                    {completed ? 'Invested' : 'Pending'}
                  </div>
                </div>
              </div>

              {editingSplits && (
                <div className="mt-2.5 flex items-center gap-3 border-t border-slate-100 pt-2.5">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={asset.percent}
                    aria-label={`${asset.name} percentage`}
                    onChange={(e) => handlePercentChange(asset.id, Number(e.target.value))}
                    className="flex-1 accent-emerald-700"
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={asset.percent}
                    aria-label={`${asset.name} percent value`}
                    onChange={(e) => handlePercentChange(asset.id, Number(e.target.value))}
                    className="min-h-[38px] w-16 rounded-xl border border-slate-200 px-2 text-center text-sm font-semibold"
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        {editingSplits && (
          <form onSubmit={handleAddCustomAsset} className="mt-3 flex gap-2">
            <input
              type="text"
              value={newAssetName}
              onChange={(e) => setNewAssetName(e.target.value)}
              placeholder="Add asset (e.g. REITs, US Stocks)"
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 px-3 text-sm"
            />
            <button
              type="submit"
              className="pressable inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </form>
        )}
      </section>

      {/* Compound Growth Projector */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-semibold text-slate-950">Compound Growth Projector</h2>
          </div>
          {!metrics.isEmergencyFunded && (
            <button
              type="button"
              onClick={() => setPreview40Boost((v) => !v)}
              className={`pressable min-h-[34px] rounded-full px-3 text-[11px] font-semibold ${
                preview40Boost
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {preview40Boost ? '40% Boost On' : 'Preview 40% Boost'}
            </button>
          )}
        </div>

        {/* Projected Wealth Headline */}
        <div className="rounded-2xl bg-slate-50 p-3.5">
          <div className="text-xs text-slate-500">
            Projected corpus in {years} years ({cagr}% CAGR, {stepUp}% annual step-up)
          </div>
          <div className="display-balance mt-1 text-3xl font-bold text-emerald-800">
            {privacy ? (
              <MoneyText amount={finalPoint.totalValue} compact privacyBlur />
            ) : (
              formatCompactINR(finalPoint.totalValue)
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
            <span>
              Invested:{' '}
              <strong className="text-slate-900">
                {privacy ? (
                  <MoneyText amount={finalPoint.totalContributed} compact privacyBlur />
                ) : (
                  formatCompactINR(finalPoint.totalContributed)
                )}
              </strong>
            </span>
            <span>
              Est. Gains:{' '}
              <strong className="text-emerald-700">
                {privacy ? (
                  <MoneyText amount={finalPoint.gains} compact privacyBlur />
                ) : (
                  formatCompactINR(finalPoint.gains)
                )}
              </strong>
            </span>
          </div>
        </div>

        {/* SVG Chart */}
        <div className="mt-3 overflow-hidden rounded-2xl bg-white p-2 ring-1 ring-slate-100">
          <svg
            viewBox={`0 0 ${svgChart.width} ${svgChart.height}`}
            className="h-36 w-full"
            role="img"
            aria-label={`Compound growth chart over ${years} years`}
          >
            <defs>
              <linearGradient id="corpusGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#047857" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#047857" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={svgChart.areaPath} fill="url(#corpusGrad)" />
            <path
              d={svgChart.contribLine}
              fill="none"
              stroke="#94A3B8"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
            <path d={svgChart.valueLine} fill="none" stroke="#047857" strokeWidth="2.5" />
            <circle cx={svgChart.last.x} cy={svgChart.last.yVal} r="4" fill="#047857" />
          </svg>
          <div className="flex justify-between px-2 text-[11px] text-slate-500">
            <span>Today</span>
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-slate-400" /> Contributed
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-3 bg-emerald-700" /> Wealth
              </span>
            </span>
            <span>Year {years}</span>
          </div>
        </div>

        {/* Horizon + Sliders */}
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-4 gap-1.5">
            {([5, 10, 20, 30] as const).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setYears(yr);
                  onUpdateSettings({ defaultProjectionYears: yr });
                }}
                className={`pressable min-h-[40px] rounded-xl text-xs font-semibold ${
                  years === yr
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {yr} Yrs
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Monthly Investment Pace</span>
              <span className="font-bold text-slate-900">
                <MoneyText amount={effectiveMonthlySip} privacyBlur={privacy} />/mo
              </span>
            </div>
            <input
              type="range"
              min="1000"
              max="200000"
              step="1000"
              value={monthlySip}
              aria-label="Monthly investment pace"
              onChange={(e) => setMonthlySip(Number(e.target.value))}
              className="w-full accent-emerald-700"
            />

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-slate-600">Expected Return (CAGR)</span>
              <span className="font-bold text-slate-900">{cagr}% p.a.</span>
            </div>
            <input
              type="range"
              min="6"
              max="22"
              step="0.5"
              value={cagr}
              aria-label="Expected annual return percentage"
              onChange={(e) => setCagr(Number(e.target.value))}
              className="w-full accent-emerald-700"
            />

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-slate-600">Annual Step-Up</span>
              <div className="flex gap-1.5">
                {[0, 5, 10].map((su) => (
                  <button
                    key={su}
                    type="button"
                    onClick={() => {
                      setStepUp(su);
                      onUpdateSettings({ defaultStepUpPercent: su });
                    }}
                    className={`min-h-[32px] rounded-lg px-2.5 text-xs font-semibold ${
                      stepUp === su ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'
                    }`}
                  >
                    {su}%
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-xs">
              <label htmlFor="existing-corpus-input" className="text-slate-600">
                Existing Portfolio (₹)
              </label>
              <input
                id="existing-corpus-input"
                type="number"
                inputMode="decimal"
                min="0"
                value={state.settings.existingPortfolioBalance}
                onChange={(e) =>
                  onUpdateSettings({
                    existingPortfolioBalance: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="min-h-[38px] w-32 rounded-xl border border-slate-200 bg-white px-2.5 text-right text-xs font-semibold"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
