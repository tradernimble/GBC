export function formatCurrency(value, symbol = '$') {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '';
  return `${symbol} ${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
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
