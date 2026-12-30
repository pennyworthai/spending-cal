import React, { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ParsedStatementItem, parseSmsOrStatementLines, validateAccountMetadata } from '../lib/smsParser';
import { round2 } from '../lib/format';
import {
  AccountType,
  BankAccountRecord,
  CloudVerificationReport,
  FinanceState,
} from '../types/finance';
import { MoneyText } from './MoneyText';

interface AccountsVaultPanelProps {
  state: FinanceState;
  privacy: boolean;
  userEmail?: string | null;
  pinEnabled: boolean;
  onAddAccount: (payload: Omit<BankAccountRecord, 'id' | 'createdAt' | 'archived'>) => void;
  onUpdateAccount: (id: string, patch: Partial<BankAccountRecord>) => void;
  onDeleteAccount: (id: string) => void;
  onImportParsedItem: (item: ParsedStatementItem) => void;
  onVerifyCloud?: () => Promise<CloudVerificationReport | null>;
}

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Bank Account',
  credit_card: 'Credit Card',
  cash: 'Cash Wallet',
  upi_wallet: 'UPI App / Wallet',
};

export const AccountsVaultPanel: React.FC<AccountsVaultPanelProps> = ({
  state,
  privacy,
  userEmail,
  pinEnabled,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onImportParsedItem,
  onVerifyCloud,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('bank');
  const [last4, setLast4] = useState('');
  const [balanceStr, setBalanceStr] = useState('0');
  const [limitStr, setLimitStr] = useState('');
  const [billingDayStr, setBillingDayStr] = useState('');
  const [dueDayStr, setDueDayStr] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // SMS / CSV Parser state
  const [smsText, setSmsText] = useState('');
  const [parsedItems, setParsedItems] = useState<ParsedStatementItem[]>([]);
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());
  const [smsFeedback, setSmsFeedback] = useState<string | null>(null);

  // Cloud verification state
  const [verifying, setVerifying] = useState(false);
  const [report, setReport] = useState<CloudVerificationReport | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setAccountType('bank');
    setLast4('');
    setBalanceStr('0');
    setLimitStr('');
    setBillingDayStr('');
    setDueDayStr('');
    setNote('');
    setFormError(null);
  };

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: name.trim(),
      accountType,
      last4: last4.trim() || undefined,
      currentBalance: round2(Number(balanceStr) || 0),
      creditLimit: limitStr.trim() ? round2(Number(limitStr)) : undefined,
      billingDay: billingDayStr.trim() ? Math.round(Number(billingDayStr)) : undefined,
      dueDay: dueDayStr.trim() ? Math.round(Number(dueDayStr)) : undefined,
      note: note.trim(),
    };
    const err = validateAccountMetadata(payload);
    if (err) {
      setFormError(err);
      return;
    }
    if (editingId) {
      onUpdateAccount(editingId, payload);
    } else {
      onAddAccount(payload);
    }
    resetForm();
    setShowForm(false);
  };

  const handleParseSms = () => {
    const items = parseSmsOrStatementLines(smsText, state);
    setParsedItems(items);
    setImportedIds(new Set());
    setSmsFeedback(
      items.length === 0
        ? 'No amount patterns found. Try pasting a bank/UPI SMS or CSV line (date,merchant,amount).'
        : `Parsed ${items.length} transaction(s) locally on your device — review before adding.`
    );
  };

  const handleVerifyClick = async () => {
    if (!onVerifyCloud) return;
    setVerifying(true);
    try {
      const res = await onVerifyCloud();
      setReport(res);
    } finally {
      setVerifying(false);
    }
  };

  const activeAccounts = (state.accounts ?? []).filter((a) => !a.archived);

  return (
    <div className="space-y-4">
      {/* Bank & Card Accounts Vault (Metadata Only — Zero Credentials!) */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-950">
              <Landmark className="h-4 w-4 text-slate-700" />
              Banks, Cards &amp; UPI Wallets
            </h2>
            <p className="text-[11px] text-slate-500">
              Safe labels &amp; last 4 digits only — never full card numbers, CVV, or PINs
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm((v) => !v);
            }}
            className="pressable inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleSaveAccount} className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3">
            {formError && (
              <div role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAccountType(t)}
                  className={`min-h-[34px] rounded-xl text-[11px] font-semibold ${
                    accountType === t
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200'
                  }`}
                >
                  {ACCOUNT_TYPE_LABELS[t]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="HDFC Savings / GPay"
                aria-label="Account nickname"
                className="col-span-2 min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Last 4"
                aria-label="Last 4 digits"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-2 text-center text-xs font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={balanceStr}
                onChange={(e) => setBalanceStr(e.target.value)}
                placeholder="Balance / Used (₹)"
                aria-label="Account balance"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold"
              />
              {accountType === 'credit_card' && (
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={limitStr}
                  onChange={(e) => setLimitStr(e.target.value)}
                  placeholder="Credit Limit (₹)"
                  aria-label="Credit limit"
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                />
              )}
            </div>

            {accountType === 'credit_card' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={billingDayStr}
                  onChange={(e) => setBillingDayStr(e.target.value)}
                  placeholder="Billing day (1-31)"
                  aria-label="Billing day"
                  className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
                />
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={dueDayStr}
                  onChange={(e) => setDueDayStr(e.target.value)}
                  placeholder="Due day (1-31)"
                  aria-label="Due day"
                  className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
                />
              </div>
            )}

            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. Primary salary account)"
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
            />

            <button
              type="submit"
              className="pressable min-h-[42px] w-full rounded-xl bg-slate-900 text-xs font-semibold text-white"
            >
              {editingId ? 'Update Account' : 'Save Safe Account'}
            </button>
          </form>
        )}

        <div className="mt-3 space-y-2">
          {activeAccounts.length === 0 ? (
            <p className="rounded-2xl bg-slate-50 p-3 text-center text-xs text-slate-500">
              No accounts added yet. Add your Bank, Credit Card (last 4 only), Cash, or UPI wallet label.
            </p>
          ) : (
            activeAccounts.map((acc) => {
              const utilPct =
                acc.accountType === 'credit_card' && acc.creditLimit && acc.creditLimit > 0
                  ? Math.min(100, round2((Math.max(0, acc.currentBalance) / acc.creditLimit) * 100))
                  : null;
              return (
                <div key={acc.id} className="rounded-2xl bg-slate-50 px-3 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {acc.accountType === 'credit_card' ? (
                        <CreditCard className="h-4 w-4 shrink-0 text-amber-700" />
                      ) : acc.accountType === 'upi_wallet' ? (
                        <Smartphone className="h-4 w-4 shrink-0 text-blue-700" />
                      ) : acc.accountType === 'cash' ? (
                        <Wallet className="h-4 w-4 shrink-0 text-emerald-700" />
                      ) : (
                        <Landmark className="h-4 w-4 shrink-0 text-slate-700" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">
                          {acc.name}
                          {acc.last4 ? ` · ••${acc.last4}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {ACCOUNT_TYPE_LABELS[acc.accountType]}
                          {acc.dueDay ? ` · Due day ${acc.dueDay}` : ''}
                          {acc.note ? ` · ${acc.note}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="tabular-nums font-bold text-slate-950">
                        <MoneyText amount={acc.currentBalance} privacyBlur={privacy} />
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit account ${acc.name}`}
                        onClick={() => {
                          setEditingId(acc.id);
                          setName(acc.name);
                          setAccountType(acc.accountType);
                          setLast4(acc.last4 ?? '');
                          setBalanceStr(String(acc.currentBalance));
                          setLimitStr(acc.creditLimit !== undefined ? String(acc.creditLimit) : '');
                          setBillingDayStr(acc.billingDay !== undefined ? String(acc.billingDay) : '');
                          setDueDayStr(acc.dueDay !== undefined ? String(acc.dueDay) : '');
                          setNote(acc.note);
                          setFormError(null);
                          setShowForm(true);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete account ${acc.name}`}
                        onClick={() => onDeleteAccount(acc.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {utilPct !== null && (
                    <div className="mt-2">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
                        <div
                          className={`h-full rounded-full ${utilPct >= 75 ? 'bg-rose-600' : 'bg-amber-600'}`}
                          style={{ width: `${utilPct}%` }}
                        />
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {utilPct}% of <MoneyText amount={acc.creditLimit!} privacyBlur={privacy} /> limit
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Safe On-Device UPI / Bank SMS & CSV Paste Importer */}
      <section className="frosted-card rounded-3xl p-4">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-950">
          <Smartphone className="h-4 w-4 text-blue-700" />
          Safe UPI / Bank SMS Import (On-Device)
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-500">
          Direct UPI API sync isn&apos;t available free in India without RBI Account Aggregators. Paste SMS alerts or CSV lines here — parsed 100% locally with zero bank credentials.
        </p>

        <textarea
          value={smsText}
          onChange={(e) => setSmsText(e.target.value)}
          rows={3}
          placeholder="Example: INR 250.00 debited via UPI to SWIGGY on 30-12-26"
          aria-label="Paste bank or UPI SMS text"
          className="mt-2.5 w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />

        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={handleParseSms}
            disabled={!smsText.trim()}
            className="pressable min-h-[40px] flex-1 rounded-xl bg-blue-700 text-xs font-semibold text-white disabled:opacity-40"
          >
            Preview Parsed Entries
          </button>
          {smsText && (
            <button
              type="button"
              onClick={() => {
                setSmsText('');
                setParsedItems([]);
                setSmsFeedback(null);
              }}
              className="min-h-[40px] rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-700"
            >
              Clear
            </button>
          )}
        </div>

        {smsFeedback && (
          <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-700">
            {smsFeedback}
          </div>
        )}

        {parsedItems.length > 0 && (
          <div className="mt-2.5 space-y-2">
            {parsedItems.map((item) => {
              const added = importedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-900">
                      {item.title}
                      {item.isDuplicate && (
                        <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          Possible duplicate
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {item.date} · {item.direction === 'credit' ? 'Income' : `${item.bucket} expense`}
                      {item.last4 ? ` · ••${item.last4}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`tabular-nums font-bold ${
                        item.direction === 'credit' ? 'text-emerald-700' : 'text-slate-950'
                      }`}
                    >
                      {item.direction === 'credit' ? '+' : '-'}
                      <MoneyText amount={item.amount} privacyBlur={privacy} />
                    </span>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => {
                        onImportParsedItem(item);
                        setImportedIds((prev) => new Set([...prev, item.id]));
                      }}
                      className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-semibold ${
                        added
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-slate-900 text-white'
                      }`}
                    >
                      {added ? 'Added ✓' : 'Add'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Live Cloud Data Verification & Security Status */}
      <section className="frosted-card rounded-3xl p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-950">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Data Verification &amp; Privacy
            </h2>
            <p className="text-[11px] text-slate-500">
              Owner-only Supabase RLS · Zero bank passwords stored
            </p>
          </div>
          {userEmail && onVerifyCloud && (
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleVerifyClick()}
              className="pressable inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-700 px-3 text-[11px] font-semibold text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`} />
              Verify Cloud Match
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl bg-emerald-50/70 px-2.5 py-2 text-emerald-950">
            <div className="font-semibold">Access Control</div>
            <div>{userEmail ? 'Owner-Only RLS ✓' : 'Device-Only Mode'}</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-2.5 py-2 text-slate-800">
            <div className="font-semibold">App Lock &amp; Blur</div>
            <div>{pinEnabled ? '4-Digit PIN On ✓' : 'PIN Off'} · Eye Blur Ready</div>
          </div>
        </div>

        {report && (
          <div className="mt-3 space-y-1.5 rounded-2xl bg-slate-50 p-3 text-xs">
            <div className="flex items-center justify-between font-semibold">
              <span className={report.inSync ? 'text-emerald-800' : 'text-amber-800'}>
                {report.inSync ? (
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Local &amp; Cloud Match 100%
                  </span>
                ) : (
                  'Difference detected — tap Sync Now'
                )}
              </span>
            </div>
            {report.sections.map((sec) => (
              <div key={sec.label} className="flex items-center justify-between text-[11px]">
                <span className="text-slate-700">{sec.label}</span>
                <span className={sec.matches ? 'font-semibold text-emerald-800' : 'font-semibold text-amber-800'}>
                  Local {sec.localCount} / Cloud {sec.cloudCount} {sec.matches ? '✓' : '≠'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
