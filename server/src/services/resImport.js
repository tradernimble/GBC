const ExcelJS = require('exceljs');
const { Readable } = require('stream');

// Grid field, column title used in the template, and other titles accepted.
const COLUMNS = [
  ['borrower_number', 'Borrower #', 'borrower number', 'borrower no'],
  ['relationship', 'Relationship'],
  ['tce_code', 'TCE Code'],
  ['borrower_name', 'Borrower Name', 'borrower'],
  ['loan_number', 'Loan Number', 'loan #', 'loan no'],
  ['officer', 'Officer'],
  ['origin_date', 'Origin Date', 'origination date'],
  ['maturity_date', 'Maturity Date'],
  ['product', 'Product'],
  ['proposed_risk_rating', 'Proposed Risk Rating', 'risk rating'],
  ['interest_rate', 'Interest Rate', 'rate'],
  ['gbc_loan_amount', 'Loan Amount', 'gbc loan amount'],
  ['gbc_commit', 'Commit', 'gbc commit', 'commitment'],
  ['gbc_principal', 'Principal', 'gbc principal', 'principal balance'],
  ['gbc_available', 'Available', 'gbc available'],
  ['set_tce_code', 'Set TCE Code'],
  ['set_tce_relation', 'Set TCE Relation'],
];

const DATES = new Set(['origin_date', 'maturity_date']);
const NUMBERS = new Set(['interest_rate', 'gbc_loan_amount', 'gbc_commit', 'gbc_principal', 'gbc_available']);
const MAX_ROWS = 500;

const normalise = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

const fail = (message) => Object.assign(new Error(message), { expose: true });

// Formula, hyperlink and rich-text cells arrive as objects.
function plain(value) {
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if ('result' in value) return value.result;
    if (value.richText) return value.richText.map(t => t.text).join('');
    if ('text' in value) return value.text;
    return null;
  }
  return value;
}

function convert(key, raw) {
  const value = plain(raw);
  if (value === null || value === undefined || value === '') return DATES.has(key) || NUMBERS.has(key) ? null : '';
  if (DATES.has(key)) {
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  if (NUMBERS.has(key)) {
    const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/[$,%\s]/g, ''));
    return Number.isNaN(n) ? null : n;
  }
  return String(value).trim();
}

async function parseExposureFile(buffer, fileName) {
  const workbook = new ExcelJS.Workbook();
  if (/\.csv$/i.test(fileName)) {
    // Keep cells as text so codes such as 0472 keep their leading zero.
    await workbook.csv.read(Readable.from(buffer), { map: (v) => v });
  } else {
    await workbook.xlsx.load(buffer);
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) throw fail('The file has no worksheet');

  const byTitle = new Map();
  for (const [key, ...titles] of COLUMNS) titles.forEach(t => byTitle.set(normalise(t), key));

  const fields = new Map();
  sheet.getRow(1).eachCell((cell, col) => {
    const key = byTitle.get(normalise(plain(cell.value)));
    if (key) fields.set(col, key);
  });
  if (fields.size === 0) {
    throw fail('No recognised column titles in the first row. Use the template.');
  }

  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const item = {};
    for (const [key] of COLUMNS) item[key] = convert(key, null);
    for (const [col, key] of fields) item[key] = convert(key, row.getCell(col).value);
    if (Object.values(item).some(v => v !== '' && v !== null)) rows.push(item);
  });

  if (rows.length === 0) throw fail('The file has column titles but no data rows');
  if (rows.length > MAX_ROWS) throw fail(`The file has more than ${MAX_ROWS} rows`);
  return rows;
}

function buildTemplate() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Exposure');
  sheet.columns = COLUMNS.map(([, title]) => ({ header: title, width: 18 }));
  sheet.getRow(1).font = { bold: true };
  return workbook.xlsx.writeBuffer();
}

module.exports = { parseExposureFile, buildTemplate };
