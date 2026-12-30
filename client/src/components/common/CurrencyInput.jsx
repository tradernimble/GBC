import { useState } from 'react';
import { formatCurrency } from '../../utils/format';
import { useConfig } from '../../context/ConfigContext';

/**
 * Money field shown as US currency ($1,234.00). While focused it holds the
 * plain number so it can be typed and edited without the cursor jumping.
 */
export default function CurrencyInput({ value, onChange, ...rest }) {
  const { config } = useConfig();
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
      value={draft ?? formatCurrency(value, config.currency_symbol || '$')}
      onFocus={() => setDraft(value === null || value === undefined ? '' : String(value))}
      onBlur={() => setDraft(null)}
      onChange={(e) => change(e.target.value)}
    />
  );
}
