import { formatCurrency, formatDisplayDate } from './format';

// jsPDF and its autotable plugin weigh ~400 kB together. Loading them on
// demand keeps them out of the initial bundle, since most sessions never
// export a document.
let pdfLibs = null;
async function loadPdfLibs() {
  if (!pdfLibs) {
    const [jspdf, autotable] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    pdfLibs = {
      jsPDF: jspdf.default ?? jspdf.jsPDF,
      autoTable: autotable.default ?? autotable.autoTable,
    };
  }
  return pdfLibs;
}

function drawHeader(doc, config, title, subtitle) {
  const primary = config.primary_color || '#1565C0';
  doc.setFillColor(primary);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 26, 'F');
  doc.setTextColor('#FFFFFF');
  doc.setFontSize(9);
  doc.text(String(config.bank_name || ''), 14, 11);
  doc.setFontSize(13);
  doc.text(title, doc.internal.pageSize.getWidth() / 2, 12, { align: 'center' });
  if (subtitle) {
    doc.setFontSize(9);
    doc.text(String(subtitle), doc.internal.pageSize.getWidth() / 2, 19, { align: 'center' });
  }
  doc.setTextColor('#1F2933');
}

const cell = (v) => (v === null || v === undefined ? '' : String(v));

function keyValueTable(doc, autoTable, startY, rows, primary) {
  const body = rows
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => [k, cell(v)]);

  if (body.length === 0) return startY;

  autoTable(doc, {
    startY,
    body,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [241, 243, 245], cellWidth: 58 } },
  });
  return doc.lastAutoTable.finalY + 6;
}

function dataTable(doc, autoTable, startY, head, body, primary) {
  autoTable(doc, {
    startY,
    head: [head],
    body: body.map(r => r.map(cell)),
    theme: 'striped',
    styles: { fontSize: 7.5, cellPadding: 1.5 },
    headStyles: { fillColor: primary },
  });
  return doc.lastAutoTable.finalY + 6;
}

// Starts a new page when the next block would run off the bottom.
function ensureSpace(doc, y, needed = 40) {
  if (y + needed > doc.internal.pageSize.getHeight() - 15) {
    doc.addPage();
    return 20;
  }
  return y;
}

export async function exportLarToPdf({ lar, borrowers, guarantors, loans, signatures, config }) {
  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const cur = config.currency_symbol || '$';
  const primary = config.primary_color || '#1565C0';

  drawHeader(doc, config, `Loan Approval Request (${lar.ref_no})`, config.app_subtitle);

  let y = 32;
  doc.setFontSize(10);
  doc.text('Loan Details', 14, y);
  y = keyValueTable(doc, autoTable, y + 3, [
    ['Relationship Status', lar.relationship_status],
    ['Relationship Manager', lar.relationship_manager_name],
    ['Prepared By', lar.prepared_by],
    ['Sponsor', lar.sponsor],
    ['Originating Bank', lar.originating_bank],
    ['LOB Branch', lar.lob_branch],
    ['Business Type / Occupation', lar.business_type_occupation],
    ['TCE Relationship Name', lar.tce_relationship_name],
    ['TCE Relationship Code', lar.tce_relationship_code],
    ['Total Credit Exposure (Current)', formatCurrency(lar.total_credit_exposure_current, cur)],
    ['Total Credit Exposure (Proposed)', formatCurrency(lar.total_credit_exposure_proposed, cur)],
    ['ACH Exposure (Current)', formatCurrency(lar.ach_exposure_current, cur)],
    ['ACH Exposure (Proposed)', formatCurrency(lar.ach_exposure_proposed, cur)],
    ['Serves as Annual Review', lar.serves_as_annual_review ? 'Yes' : 'No'],
    ['Status', lar.status],
  ], primary);

  if (borrowers?.length) {
    y = ensureSpace(doc, y);
    doc.setFontSize(10);
    doc.text('Borrower Information', 14, y);
    y = dataTable(doc, autoTable, y + 3,
      ['Borrower Name', 'Revenue (Prior Yr)', 'Revenue (2 Yrs Prior)', 'Entity Type', 'OFAC'],
      borrowers.map(b => [
        b.borrower_name,
        formatCurrency(b.annual_revenue_prior, cur),
        formatCurrency(b.annual_revenue_2yr_prior, cur),
        b.type_of_entity,
        b.ofac_alert,
      ]), primary);
  }

  if (guarantors?.length) {
    y = ensureSpace(doc, y);
    doc.setFontSize(10);
    doc.text('Guarantor Information', 14, y);
    y = dataTable(doc, autoTable, y + 3,
      ['Guarantor Name', 'Guarantee Type', 'OFAC'],
      guarantors.map(g => [g.guarantor_name, g.guarantee_type, g.ofac_alert]), primary);
  }

  (loans || []).forEach((loan, i) => {
    y = ensureSpace(doc, y, 60);
    doc.setFontSize(10);
    doc.text(`Loan ${i + 1} Summary`, 14, y);
    y = keyValueTable(doc, autoTable, y + 3, [
      ['Loan Number', loan.loan_number],
      ['Loan Request', loan.loan_request],
      ['Loan Type', loan.loan_type],
      ['Loan Description', loan.loan_description],
      ['Total Loan Amount', formatCurrency(loan.total_loan_amount, cur)],
      ['Less Participation', formatCurrency(loan.less_participation, cur)],
      ['Net Loan Amount', formatCurrency(loan.net_gbc_loan_amount, cur)],
      ['Loan Purpose', loan.loan_purpose],
      ['Repayment Terms', loan.repayment_terms],
      ['Term / Maturity', loan.term_maturity],
      ['Interest Rate', loan.interest_rate],
      ['Fixed Or Floating', loan.fixed_or_floating],
      ['Loan Fees', formatCurrency(loan.loan_fees, cur)],
      ['Combined LTV', loan.combined_ltv],
      ['Combined LTC', loan.combined_ltc],
    ], primary);

    if (loan.collateral?.length) {
      y = ensureSpace(doc, y);
      y = dataTable(doc, autoTable, y,
        ['Collateral', 'Value', 'Valuation Type', 'Cost', 'Adv Rate', 'Prior Liens', 'Net Margin Value'],
        loan.collateral.map(c => [
          c.collateral_description,
          formatCurrency(c.value, cur),
          c.valuation_type,
          formatCurrency(c.cost, cur),
          c.proposed_advance_rate,
          formatCurrency(c.prior_liens, cur),
          formatCurrency(c.net_margin_value, cur),
        ]), primary);
    }

    if (loan.exceptions?.length) {
      y = ensureSpace(doc, y);
      y = dataTable(doc, autoTable, y,
        ['Exception', 'Action', 'Loan #', 'Compensating Factor'],
        loan.exceptions.map(e => [
          e.exception_name, e.action, e.loan_number, e.compensating_factor,
        ]), primary);
    }
  });

  if (lar.additional_comments || lar.environmental_concerns || lar.conditions_to_close) {
    y = ensureSpace(doc, y);
    doc.setFontSize(10);
    doc.text('Other Loan Information', 14, y);
    y = keyValueTable(doc, autoTable, y + 3, [
      ['Additional Comments', lar.additional_comments],
      ['Environmental Concerns', lar.environmental_concerns],
      ['Conditions to Close', lar.conditions_to_close],
    ], primary);
  }

  if (signatures?.length) {
    y = ensureSpace(doc, y, 60);
    doc.setFontSize(10);
    doc.text('Loan Approval', 14, y);
    autoTable(doc, {
      startY: y + 3,
      head: [['Approval Role', 'Typed Name', 'Date', 'Status']],
      body: signatures.map(s => [
        s.role_title,
        cell(s.typed_name),
        s.signature_date ? formatDisplayDate(s.signature_date) : '',
        s.status,
      ]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: primary },
    });
  }

  doc.save(`${lar.ref_no}.pdf`);
}

// Generic renderer for AMP, RES, IAF and the Loan Code Worksheet. Each section
// is either a list of label/value rows or a table.
export async function exportGenericToPdf({ title, config, sections }) {
  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const primary = config.primary_color || '#1565C0';

  drawHeader(doc, config, title);
  let y = 32;

  for (const section of sections) {
    y = ensureSpace(doc, y, 50);
    doc.setFontSize(10);
    doc.text(section.title, 14, y);
    y += 3;

    if (section.rows) {
      y = keyValueTable(doc, autoTable, y, section.rows, primary);
    } else if (section.table) {
      y = dataTable(doc, autoTable, y, section.table.head, section.table.body, primary);
    }
  }

  doc.save(`${title.replace(/[^\w-]+/g, '_')}.pdf`);
}
