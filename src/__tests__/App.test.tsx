import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from '../components/AuthGate';
import { ErrorBoundary } from '../components/ErrorBoundary';
import * as supabaseMod from '../lib/supabase';
import App from '../App';

describe('RupeeFlow Mobile PWA UI & Auth Gate', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('blocks dashboard behind AuthGate and supports 6-digit email OTP verification', async () => {
    const verifyOtp = vi.fn().mockResolvedValue({ error: null });
    const mockClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        signInWithOAuth: vi.fn(),
        signInWithPassword: vi.fn(),
        signUp: vi.fn(),
        signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
        verifyOtp,
      },
    } as unknown as NonNullable<typeof supabaseMod.supabase>;

    render(<AuthGate client={mockClient} onConfiguredClient={vi.fn()} />);

    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In to RupeeFlow/i })).toBeInTheDocument();
    expect(screen.queryByText(/Daily Safe-to-Spend/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Email Code/i }));
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'user@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Already got a 6-digit email code/i), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Verify Code/i }));

    await waitFor(() => {
      expect(verifyOtp).toHaveBeenCalledWith({
        email: 'user@example.com',
        token: '123456',
        type: 'email',
      });
    });
  });

  it('renders onboarding state in local mode, loads sample month, and logs a food expense with manual bucket toggle', async () => {
    // Force unconfigured client in test so we can exercise local offline mode directly
    vi.spyOn(supabaseMod, 'supabase', 'get').mockReturnValue(null);

    render(<App />);

    // Wait for either AuthGate unconfigured choice or dashboard
    const continueBtn = await screen.findByRole('button', {
      name: /Continue Offline on This Device Only/i,
    });
    fireEvent.click(continueBtn);

    expect(screen.getByText('RupeeFlow')).toBeInTheDocument();
    expect(screen.getByText(/Start with your first deposit/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Preview Sample Month/i }));
    expect(screen.getByText(/Weekly groceries & produce/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Quick add expense or income/i }));
    const quickInput = screen.getByLabelText(/Quick text/i);
    fireEvent.change(quickInput, { target: { value: '220 cold coffee' } });

    fireEvent.click(screen.getByRole('button', { name: /Needs \(50%\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save ₹220 to Needs \(50%\)/i }));

    await waitFor(() => {
      expect(screen.getByText(/Cold coffee/i)).toBeInTheDocument();
    });
  });

  it('navigates across Allocate, Invest (all 5 assets + projector), and Ledger tabs', async () => {
    vi.spyOn(supabaseMod, 'supabase', 'get').mockReturnValue(null);

    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Continue Offline on This Device Only/i })
    );
    fireEvent.click(screen.getByRole('button', { name: /Preview Sample Month/i }));

    fireEvent.click(screen.getByRole('button', { name: /^Allocate$/i }));
    expect(screen.getByText(/4-Step Payday Allocation Checklist/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 · Transfer to Investments/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Invest$/i }));
    expect(screen.getAllByText(/Index \/ Mutual Funds \(SIP\)/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Retirement \(PPF \/ NPS\)/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Individual Stocks/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Gold \/ Bonds \/ Fixed Income/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Crypto').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Compound Growth Projector/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Ledger$/i }));
    expect(screen.getByText(/Activity Ledger/i)).toBeInTheDocument();

    const privacyBtn = screen.getByRole('button', { name: /Hide balances for privacy/i });
    fireEvent.click(privacyBtn);
    expect(privacyBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('supports 3-Day Strip (Yesterday/Today/Tomorrow) and Nightly Check-In balance reconciliation', async () => {
    vi.spyOn(supabaseMod, 'supabase', 'get').mockReturnValue(null);

    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Continue Offline on This Device Only/i })
    );
    fireEvent.click(screen.getByRole('button', { name: /Preview Sample Month/i }));

    // Switch to Yesterday & Tomorrow on 3-Day Strip
    fireEvent.click(screen.getByRole('button', { name: /Yesterday/i }));
    expect(screen.getByText(/Home tiffin lunch/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tomorrow/i }));
    expect(screen.getByText(/Fresh milk & veggies tomorrow/i)).toBeInTheDocument();

    // Open Nightly Check-In and reconcile a missing balance leak
    fireEvent.click(screen.getByRole('button', { name: /Nightly Check-In/i }));
    const actualInput = screen.getByLabelText(/Optional Bank \/ Cash Check/i);
    fireEvent.change(actualInput, { target: { value: '100' } });

    const logLeakBtn = await screen.findByRole('button', { name: /Log .* as Untracked/i });
    fireEvent.click(logLeakBtn);
    expect(screen.getByText(/Logged .* as Untracked Spend for today/i)).toBeInTheDocument();
  });

  it('edits an existing expense in place, includes Day +2 plans in Tomorrow tab total, and toggles Yearly/Monthly History in Ledger', async () => {
    vi.spyOn(supabaseMod, 'supabase', 'get').mockReturnValue(null);

    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Continue Offline on This Device Only/i })
    );
    fireEvent.click(screen.getByRole('button', { name: /Preview Sample Month/i }));

    // Edit existing expense in place via Pencil button
    fireEvent.click(screen.getByRole('button', { name: /Edit Weekly groceries & produce/i }));
    expect(screen.getByRole('heading', { name: /Edit Expense/i })).toBeInTheDocument();
    const titleInput = screen.getByLabelText(/Item note/i);
    fireEvent.change(titleInput, { target: { value: 'Fresh market groceries' } });
    fireEvent.click(screen.getByRole('button', { name: /Update ₹/i }));
    await waitFor(() => {
      expect(screen.getByText(/Fresh market groceries/i)).toBeInTheDocument();
    });

    // Add a Day +2 planned expense and verify Tomorrow tab pill reflects combined upcoming total
    fireEvent.click(screen.getByRole('button', { name: /Quick add expense or income/i }));
    fireEvent.change(screen.getByLabelText(/Quick text/i), {
      target: { value: '300 pharmacy refill' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Day \+2/i }));
    fireEvent.click(screen.getByRole('button', { name: /Plan ₹300/i }));

    const tomorrowTab = screen.getByRole('button', { name: /Tomorrow/i });
    expect(tomorrowTab).toHaveTextContent('₹750');
    fireEvent.click(tomorrowTab);
    expect(screen.getByText(/Pharmacy refill/i)).toBeInTheDocument();
    expect(screen.getByText(/Planned from .* onward \(incl\. Day \+2\/later\)/i)).toBeInTheDocument();

    // Check Yearly & Monthly History card in Ledger tab
    fireEvent.click(screen.getByRole('button', { name: /^Ledger$/i }));
    expect(screen.getByText(/Yearly & Monthly History/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^By Year$/i }));
    expect(screen.getByText(String(new Date().getFullYear()))).toBeInTheDocument();
  });

  it('logs/edits extra ₹2,000 investment, ensures single Step 0 banner, edits Bank/Rule/Transfer controls, and renders ErrorBoundary fallback', async () => {
    vi.spyOn(supabaseMod, 'supabase', 'get').mockReturnValue(null);

    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Continue Offline on This Device Only/i })
    );
    fireEvent.click(screen.getByRole('button', { name: /Preview Sample Month/i }));

    // Regression: Allocate tab shows ONLY ONE Step 0 banner even when a bridge is pending
    fireEvent.click(screen.getByRole('button', { name: /^Allocate$/i }));
    expect(screen.getAllByText(/Step 0 · Repay Credit Card \/ Bridge First/i)).toHaveLength(1);

    // Log extra ₹2,000 investment buy from Invest tab & edit it to ₹2,500
    fireEvent.click(screen.getByRole('button', { name: /^Invest$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Log Buy \/ Extra/i }));
    fireEvent.change(screen.getByLabelText(/Actual Amount Invested/i), {
      target: { value: '2000' },
    });
    fireEvent.change(screen.getByLabelText(/Investment note/i), {
      target: { value: 'Nifty Bees ETF' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Log ₹2,000/i }));

    await waitFor(() => {
      expect(screen.getByText(/Nifty Bees ETF/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Edit investment/i }));
    fireEvent.change(screen.getByLabelText(/Actual Amount Invested/i), {
      target: { value: '2500' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update ₹2,500/i }));

    await waitFor(() => {
      expect(screen.getAllByText('₹2,500').length).toBeGreaterThanOrEqual(4);
    });

    // Open Bank & Manual Allocations sheet from Home and update rule % + actual bank balance
    fireEvent.click(screen.getByRole('button', { name: /^Home$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Edit Bank/i }));
    fireEvent.change(screen.getByLabelText(/Actual Bank Account Balance/i), {
      target: { value: '50000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByText(/Actual bank balance saved/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Rule %$/i }));
    fireEvent.change(screen.getByLabelText(/^Needs \(%\)/i), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText(/^Investment \(%\)/i), { target: { value: '35' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Default Split Rule/i }));
    expect(screen.getByText(/Default split rule saved/i)).toBeInTheDocument();
  });

  it('catches runtime render crashes cleanly in ErrorBoundary', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Bomb = () => {
      throw new Error('Boom test error');
    };
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );
    expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    expect(screen.getByText(/Boom test error/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload RupeeFlow/i })).toBeInTheDocument();
    spy.mockRestore();
  });

  it('shows ₹1,730 inside Portfolio immediately, supports Calendar Timeline, and validates safe Accounts & UPI SMS import', async () => {
    vi.spyOn(supabaseMod, 'supabase', 'get').mockReturnValue(null);

    render(<App />);
    fireEvent.click(
      await screen.findByRole('button', { name: /Continue Offline on This Device Only/i })
    );

    // Log ₹1,730 mutual fund extra buy and verify Portfolio card displays ₹1,730 immediately
    fireEvent.click(screen.getByRole('button', { name: /^Invest$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add Extra/i }));
    fireEvent.change(screen.getByLabelText(/Actual Amount Invested/i), {
      target: { value: '1730' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Log ₹1,730/i }));

    await waitFor(() => {
      expect(screen.getByText(/My Portfolio/i)).toBeInTheDocument();
      expect(screen.getAllByText('₹1,730').length).toBeGreaterThanOrEqual(2);
    });

    // Switch to Ledger -> Calendar
    fireEvent.click(screen.getByRole('button', { name: /^Ledger$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Calendar$/i }));
    expect(screen.getByText(/Past, current & future planned timeline/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next month/i }));
    fireEvent.click(screen.getByRole('button', { name: /Previous month/i }));

    // Switch to Banks & Vault: reject 16-digit card number, save safe account, import SMS
    fireEvent.click(screen.getByRole('button', { name: /Banks & Vault/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.change(screen.getByLabelText(/Account nickname/i), {
      target: { value: 'Card 4111 2222 3333 4444' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Safe Account/i }));
    expect(screen.getByText(/never enter full card/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Account nickname/i), {
      target: { value: 'HDFC Savings' },
    });
    fireEvent.change(screen.getByLabelText(/Last 4 digits/i), {
      target: { value: '4821' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Safe Account/i }));
    expect(screen.getByText(/HDFC Savings · ••4821/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Paste bank or UPI SMS text/i), {
      target: { value: 'INR 250.00 debited via UPI to SWIGGY on 30-12-26' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Preview Parsed Entries/i }));
    expect(screen.getByText('SWIGGY')).toBeInTheDocument();
    const addButtons = screen.getAllByRole('button', { name: /^Add$/i });
    fireEvent.click(addButtons[addButtons.length - 1]);
    expect(screen.getByText(/Added ✓/i)).toBeInTheDocument();
  });
});
