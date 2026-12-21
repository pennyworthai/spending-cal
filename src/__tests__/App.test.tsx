import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';

describe('RupeeFlow Mobile PWA UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders onboarding state, loads sample month, and logs a food expense with manual bucket toggle', () => {
    render(<App />);

    expect(screen.getByText('RupeeFlow')).toBeInTheDocument();
    expect(screen.getByText('Start with your first deposit')).toBeInTheDocument();

    // Load sample freelance month
    fireEvent.click(screen.getByRole('button', { name: /Preview Sample Month/i }));
    expect(screen.getByText(/Weekly groceries & produce/i)).toBeInTheDocument();

    // Open Quick Add sheet
    fireEvent.click(screen.getByRole('button', { name: /Quick add expense or income/i }));

    const quickInput = screen.getByLabelText(/Quick text/i);
    fireEvent.change(quickInput, { target: { value: '220 cold coffee' } });

    // Auto-detected Enjoyment (10%), override manually to Needs (50%)
    fireEvent.click(screen.getByRole('button', { name: /Needs \(50%\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save ₹220 to Needs \(50%\)/i }));

    // Verify new expense appears in recent expenses
    expect(screen.getByText(/Cold coffee/i)).toBeInTheDocument();
  });

  it('navigates across Allocate, Invest (all 5 assets + projector), and Ledger tabs', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Preview Sample Month/i }));

    // Allocate tab: 4-Step Payday Checklist + Income Streams
    fireEvent.click(screen.getByRole('button', { name: /^Allocate$/i }));
    expect(screen.getByText(/4-Step Payday Allocation Checklist/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 · Transfer to Investments/i)).toBeInTheDocument();

    // Invest tab: all 5 asset classes + Compound Growth Projector
    fireEvent.click(screen.getByRole('button', { name: /^Invest$/i }));
    expect(screen.getByText(/Index \/ Mutual Funds \(SIP\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Retirement \(PPF \/ NPS\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Individual Stocks/i)).toBeInTheDocument();
    expect(screen.getByText(/Gold \/ Bonds \/ Fixed Income/i)).toBeInTheDocument();
    expect(screen.getByText('Crypto')).toBeInTheDocument();
    expect(screen.getByText(/Compound Growth Projector/i)).toBeInTheDocument();

    // Ledger tab + Privacy blur toggle
    fireEvent.click(screen.getByRole('button', { name: /^Ledger$/i }));
    expect(screen.getByText(/Activity Ledger/i)).toBeInTheDocument();

    const privacyBtn = screen.getByRole('button', { name: /Hide balances for privacy/i });
    fireEvent.click(privacyBtn);
    expect(privacyBtn).toHaveAttribute('aria-pressed', 'true');
  });
});
