import React from 'react';
import { formatCompactINR, formatINR } from '../lib/format';

interface MoneyTextProps {
  amount: number;
  privacyBlur?: boolean;
  compact?: boolean;
  alwaysDecimals?: boolean;
  className?: string;
}

export const MoneyText: React.FC<MoneyTextProps> = ({
  amount,
  privacyBlur = false,
  compact = false,
  alwaysDecimals = false,
  className = '',
}) => {
  const formatted = compact
    ? formatCompactINR(amount)
    : formatINR(amount, { alwaysDecimals });

  return (
    <span className={`tabular-nums ${privacyBlur ? 'privacy-blur' : ''} ${className}`}>
      {formatted}
    </span>
  );
};
