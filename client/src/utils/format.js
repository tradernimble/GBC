export function formatCurrency(value, symbol = '$') {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '';
  const digits = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? '-' : ''}${symbol}${digits}`;
}

// The same money, grouped and to two places, but without the symbol. Used on
// the form, where the field's own label already names the currency and a
// symbol in every box only crowds the figure. The PDF still carries it.
export function formatAmount(value) {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// A record can hold a value that has since been disabled in Settings. Keep it
// selectable on that record so it is neither hidden nor lost on the next save.
export function withCurrent(options, value) {
  if (!value) return options;
  const has = options.some((o) => (typeof o === 'object' ? o.value : o) === value);
  return has ? options : [...options, value];
}

export function formatNumber(value) {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '';
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function formatDisplayDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatIsoDate(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

export function sum(rows, key) {
  return rows.reduce((total, row) => total + (parseFloat(row[key]) || 0), 0);
}

// Adds whole months to a date, matching the AMP "Note Date + 12 months" rule.
export function addMonths(dateValue, months) {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}
