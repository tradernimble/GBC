// Request bodies arrive as strings from HTML inputs. These helpers turn
// blank values into null rather than letting Prisma reject "" for a number.

function num(value, fallback = null) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isNaN(n) ? fallback : n;
}

function money(value) {
  return num(value, 0);
}

function date(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function str(value) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s === '' ? null : s;
}

function bool(value) {
  if (typeof value === 'boolean') return value;
  if (value === 'Yes' || value === 'true') return true;
  if (value === 'No' || value === 'false') return false;
  return false;
}

// For a Yes/No question that may be left unanswered: null means "not
// answered", so it is never mistaken for a deliberate No.
function optionalBool(value) {
  if (value === '' || value === null || value === undefined) return null;
  return bool(value);
}

module.exports = { num, money, date, str, bool, optionalBool };
