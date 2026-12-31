import { useState } from 'react';
import { formatAmount } from '../../utils/format';

/**
 * Money field: grouped to two decimal places (1,234.00). No currency symbol —
 * each field's label names the currency, so repeating it in every box only
 * crowds the figure. While focused the field holds the plain number so it can
 * be typed and edited without the cursor jumping.
 */
export default function CurrencyInput({ value, onChange, ...rest }) {
  const [draft, setDraft] = useState(null);

  const change = (text) => {
    const clean = text.replace(/[^0-9.-]/g, '');
    setDraft(clean);
    const n = Number(clean);
    onChange?.(clean === '' || Number.isNaN(n) ? '' : n);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={draft ?? formatAmount(value)}
      onFocus={() => setDraft(value === null || value === undefined ? '' : String(value))}
      onBlur={() => setDraft(null)}
      onChange={(e) => change(e.target.value)}
    />
  );
}
