import { formatCurrency, formatDisplayDate } from './format';
import { larApi, ampApi, resApi, iafApi, lcwApi, attachmentApi } from '../services/api';

export const PDF_TABS = [
  { key: 'lar', label: 'LAR Section 1' },
  { key: 'amp', label: 'LAR Section 2: AMP' },
  { key: 'res', label: 'LAR Section 3: RES' },
  { key: 'iaf', label: 'LAR Section 4: IAF' },
  { key: 'lcw', label: 'Loan Code Worksheet' },
];

// The PDF libraries are large. Loading them on demand keeps them out of the
// initial bundle, since most sessions never export a document.
let pdfLibs = null;
async function loadPdfLibs() {
  if (!pdfLibs) {
    const [jspdf, autotable, pdfLib] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
      import('pdf-lib'),
    ]);
    pdfLibs = {
      jsPDF: jspdf.default ?? jspdf.jsPDF,
      autoTable: autotable.default ?? autotable.autoTable,
      PDFDocument: pdfLib.PDFDocument,
    };
  }
  return pdfLibs;
}

const cell = (v) => (v === null || v === undefined ? '' : String(v));
const day = (v) => (v ? String(v).slice(0, 10) : '');

// A small writer that tracks the vertical position across blocks.
function createWriter(doc, autoTable, config) {
  const primary = config.primary_color || '#1565C0';
  const width = () => doc.internal.pageSize.getWidth();
  let y = 32;

  const header = (title) => {
    doc.setFillColor(primary);
    doc.rect(0, 0, width(), 26, 'F');
    doc.setTextColor('#FFFFFF');
    doc.setFontSize(9);
    doc.text(String(config.bank_name || ''), 14, 11);
    doc.setFontSize(13);
    doc.text(title, width() / 2, 19, { align: 'center' });
    doc.setTextColor('#1F2933');
    y = 32;
  };

  const heading = (title) => {
    if (y + 30 > doc.internal.pageSize.getHeight() - 15) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(10);
    doc.text(title, 14, y);
    y += 3;
  };

  const table = (options) => {
    autoTable(doc, { startY: y, styles: { fontSize: 8, cellPadding: 2 }, headStyles: { fillColor: primary }, ...options });
    y = doc.lastAutoTable.finalY + 7;
  };

  return {
    header,
    rows(title, rows) {
      const body = rows.filter(([, v]) => cell(v) !== '').map(([k, v]) => [k, cell(v)]);
      if (!body.length) return;
      heading(title);
      table({ body, theme: 'grid', columnStyles: { 0: { fontStyle: 'bold', fillColor: [241, 243, 245], cellWidth: 58 } } });
    },
    grid(title, head, body) {
      if (!body.length) return;
      heading(title);
      table({ head: [head], body: body.map((r) => r.map(cell)), theme: 'striped' });
    },
  };
}

const RENDERERS = {
  lar(out, lar, money) {
    out.rows('Loan Details', [
      ['Relationship Status', lar.relationship_status],
      ['Relationship Manager', lar.relationship_manager_name],
      ['Prepared By', lar.prepared_by],
      ['Sponsor', lar.sponsor],
      ['Originating Bank', lar.originating_bank],
      ['LOB Branch', lar.lob_branch],
      ['Business Type / Occupation', lar.business_type_occupation],
      ['TCE Relationship Name', lar.tce_relationship_name],
      ['TCE Relationship Code', lar.tce_relationship_code],
      ['Total Credit Exposure (Current)', money(lar.total_credit_exposure_current)],
      ['Total Credit Exposure (Proposed)', money(lar.total_credit_exposure_proposed)],
      ['ACH Exposure (Current)', money(lar.ach_exposure_current)],
      ['ACH Exposure (Proposed)', money(lar.ach_exposure_proposed)],
      ['Approved ACH Relationship Name', lar.approved_ach_relationship_name],
      ['Serves as Annual Review', lar.serves_as_annual_review == null ? '' : lar.serves_as_annual_review ? 'Yes' : 'No'],
      ['Status', lar.status],
    ]);
    out.grid('Borrower Information',
      ['Borrower Name', 'Revenue (Prior Yr)', 'Revenue (2 Yrs Prior)', 'Entity Type', 'OFAC'],
      (lar.borrowers || []).filter((b) => b.borrower_name).map((b) => [
        b.borrower_name, money(b.annual_revenue_prior), money(b.annual_revenue_2yr_prior),
        b.type_of_entity, b.ofac_alert,
      ]));
    out.grid('Guarantor Information', ['Guarantor Name', 'Guarantee Type', 'OFAC'],
      (lar.guarantors || []).filter((g) => g.guarantor_name)
        .map((g) => [g.guarantor_name, g.guarantee_type, g.ofac_alert]));

    (lar.loans || []).forEach((loan, i) => {
      out.rows(`Loan ${i + 1} Summary`, [
        ['Loan Request', loan.loan_request],
        ['Loan Number', loan.loan_number],
        ['Loan Type', loan.loan_type],
        ['Total Loan Amount', money(loan.total_loan_amount)],
        ['Loan Description', loan.loan_description],
        ['Current Risk Rating', loan.current_risk_rating],
        ['Proposed Risk Rating', loan.proposed_risk_rating],
        ['Less Participation', money(loan.less_participation)],
        ['SNC/Syndication/Participation', loan.snc_syndication_participation],
        ['Participant Bank(s)', loan.participant_banks],
        ['Net Loan Amount', money(loan.net_gbc_loan_amount)],
        ['Loan Purpose', loan.loan_purpose],
        ['Repayment Terms', loan.repayment_terms],
        ['Term / Maturity', loan.term_maturity],
        ['Source of Repayment - Primary', loan.source_repayment_primary],
        ['Source of Repayment - Secondary', loan.source_repayment_secondary],
        ['Interest Reserve', loan.interest_reserve],
        ['Initial Interest Reserve Amt.', money(loan.initial_interest_reserve_amt)],
        ['Interest Rate (%)', loan.interest_rate],
        ['Index', loan.interest_rate_index],
        ['Fixed Or Floating', loan.fixed_or_floating],
        ['Loan Fees', money(loan.loan_fees)],
        ['Spread', loan.spread],
        ['Employee / Reg O', loan.employee_or_reg_o],
        ['Bank Vendor', loan.bank_vendor],
        ['Appraiser', loan.appraiser],
        ['Leveraged Loan', loan.leveraged_loan],
        ['ESOP Loan', loan.esop_loan],
        ['BEFD Borrower', loan.befd_borrower],
        ['Purpose Code', loan.purpose_code],
        ['Collateral Type Primary', loan.collateral?.[0]?.collateral_type_primary],
        ['Collateral Type Secondary', loan.collateral?.[0]?.collateral_type_secondary],
        ['Combined LTV (%)', loan.combined_ltv],
        ['Combined LTC (%)', loan.combined_ltc],
        ['Key Financial Metric', loan.key_financial_metric],
        ['Metric Value', loan.key_financial_metric_value],
        ['NOI Source', loan.noi_source_date],
        ['NOI Date', day(loan.noi_date)],
        ['1st Lien 1-4 SFR', loan.first_lien_sfr],
        ['Cap Rate', loan.cap_rate],
        ['Additional Comments', loan.additional_comments],
        ['Environmental Concerns', loan.environmental_concerns],
        ['Conditions to Close', loan.conditions_to_close],
        ['Product Type', loan.product_type],
        ['Call Report Type', loan.call_report_type],
        ['Concentration Code', loan.concentration_code],
        ['NAICS', loan.naics],
        ['HVCRE', loan.hvcre],
        ['Env Question', loan.env_question],
      ]);
      out.grid(`Loan ${i + 1} Collateral`,
        ['Collateral', 'Value', 'Valuation Type', 'Cost', 'Adv Rate', 'Prior Liens', 'Net Margin Value', 'Net Margin Cost'],
        (loan.collateral || []).map((c) => [
          c.collateral_description, money(c.value), c.valuation_type, money(c.cost),
          c.proposed_advance_rate, money(c.prior_liens), money(c.net_margin_value), money(c.net_margin_cost),
        ]));
      out.grid(`Loan ${i + 1} Tracked Credit Exceptions`,
        ['Exception', 'Action', 'Loan #', 'Compensating Factor'],
        (loan.exceptions || []).map((e) => [e.exception_name, e.action, e.loan_number, e.compensating_factor]));
    });

    out.grid('Loan Approval', ['Approval Role', 'Signature', 'Typed Name', 'Date', 'Status'],
      (lar.signatures || []).map((s) => [
        s.role_title, s.signature, s.typed_name,
        s.signature_date ? formatDisplayDate(s.signature_date) : '', s.status,
      ]));
  },

  amp(out, amp) {
    out.rows('AMP Details', [
      ['Last Annual Review', day(amp.last_annual_review)],
      ['Next Annual Review', day(amp.next_annual_review)],
      ['ACH Approval Date / LAR Date', day(amp.ach_approval_date)],
      ['ACH Maturity/Annual Review Date', day(amp.ach_maturity_date)],
      ...[1, 2, 3, 4].map((n) => [`Facility #${n}`,
        [amp[`facility_${n}`], amp[`facility_${n}_secondary`], amp[`facility_${n}_tertiary`]].filter(Boolean).join(', ')]),
      ['Guarantor(s)', amp.guarantors],
      ['Closing Requirements', amp.closing_requirements],
      ['Entity Type', amp.entity_type],
      ['Fiscal Year End', amp.fiscal_year_end],
    ]);
    out.grid('Financial Reporting',
      ['Financial', 'For', 'Quality', 'Frequency', 'Days', 'Period End', 'Last In File', 'Next Owe', 'Next Due', 'Comment'],
      (amp.financialReporting || []).filter((r) => Object.values(r).some(Boolean)).map((r) => [
        r.financial, r.for_field, r.quality, r.frequency, r.days, r.period_end,
        day(r.last_in_file), day(r.next_owe_date), day(r.next_due_date), r.additional_comment,
      ]));
    out.grid('Financial Covenants', ['Type', 'Ratio', 'Defined', 'When Measured'],
      (amp.covenants || []).filter((c) => Object.values(c).some(Boolean))
        .map((c) => [c.type, c.ratio, c.defined, c.when_measured]));
    out.rows('Comments and Sign-Off', [
      ['Comment', amp.amp_comment],
      ['Relationship Manager', amp.amp_rm],
      ['Date', day(amp.amp_date)],
    ]);
  },

  res(out, res, money) {
    const rows = res.loanExposure || [];
    const total = (key) => rows.reduce((s, r) => s + (parseFloat(r[key]) || 0), 0);
    out.grid('Loan / Relationship Exposure',
      ['Borrower #', 'Borrower', 'Loan #', 'Officer', 'Product', 'Rate', 'Loan Amount', 'Commit', 'Principal'],
      rows.map((r) => [
        r.borrower_number, r.borrower_name, r.loan_number, r.officer, r.product, r.interest_rate,
        money(r.gbc_loan_amount), money(r.gbc_commit), money(r.gbc_principal),
      ]));
    out.rows('Totals', [
      ['Total Exposure Commit', money(total('gbc_commit'))],
      ['Total Exposure Principal Bal', money(total('gbc_principal'))],
    ]);
    const deposits = (title, list) => out.grid(title, ['Borrower #', 'Account #', 'Account Type', 'Avg Balance'],
      (list || []).filter((a) => Object.values(a).some(Boolean))
        .map((a) => [a.borrower_number, a.account_number, a.account_category, money(a.avg_balance)]));
    deposits('Interest-Bearing Deposits', res.interestBearing);
    deposits('Non-Interest-Bearing Deposits', res.nonInterestBearing);
  },

  iaf(out, iaf) {
    out.rows('Borrower Information', [
      ['Sponsor', iaf.sponsor],
      ['Address', iaf.address],
      ['LOB Branch', iaf.lob_branch],
      ['Date', day(iaf.iaf_date)],
      ['Current Risk Rating', iaf.current_risk_rating],
      ['Proposed Risk Rating', iaf.proposed_risk_rating],
      ['RM', iaf.rm],
      ['Original LAR Date', day(iaf.original_lar_date)],
      ['Original LAR Approval Date', day(iaf.original_lar_approval_date)],
      ['BEFD Borrower', iaf.befd_borrower],
    ]);
    out.grid('Summary Overview', ['Terms', 'As Originally Approved', 'Proposed'],
      (iaf.summaryItems || []).map((i) => [i.term_name, i.as_originally_approved, i.proposed]));
    out.rows('Justification', [['Justification', iaf.justification]]);
    out.rows('Approval', [
      ['Relationship Manager', iaf.approval_rm],
      ['Approver', iaf.approver],
      ['Approver Date', day(iaf.approver_date)],
    ]);
  },

  lcw(out, lcw, money) {
    (lcw.worksheets || []).forEach((w, i) => {
      out.rows(`Loan ${i + 1} - ${w.loan_number || ''}`, [
        ['Originating Bank', w.originating_bank],
        ['TCE Code', w.tce_code],
        ['TCE Relationship Name', w.tce_relationship_name],
        ['Loan Number', w.loan_number],
        ['LOB / Branch', w.lob_branch],
        ['Total Loan Amount', money(w.total_loan_amount)],
        ['Relationship Manager', w.relationship_manager],
        ['Relationship Review', w.relationship_review],
        ['Relationship Review Date', day(w.relationship_review_date)],
        ['Next Annual Review Date', day(w.next_annual_review_date)],
        ['Current Risk Rating', w.current_risk_rating],
        ['Proposed Risk Rating', w.proposed_risk_rating],
        ['SNC / Syndication / Participation', w.snc_syndication],
        ['Initial Interest Reserve Amount', money(w.initial_interest_reserve_amount)],
        ['Total Exposure Principal', money(w.total_exposure_gbc_principal)],
        ['Total Exposure Commit', money(w.total_exposure_gbc_commit)],
        ['Employee / Reg O', w.employee_reg_o],
        ['Bank Vendor', w.bank_vendor],
        ['Leveraged Loan', w.leveraged_loan],
        ['ESOP Loan', w.esop_loan],
        ['BEFD Borrower', w.befd_borrower],
        ['HVCRE', w.hvcre],
        ['Primary Collateral Type', w.primary_collateral_type],
        ['Secondary Collateral Type', w.secondary_collateral_type],
        ['Purpose Code', w.purpose_code],
        ['Product Type', w.product_type],
        ['Call Report Code', w.call_report_code],
        ['Concentration Code', w.concentration_code],
        ['GL Type', w.gl_type],
        ['NAICS', w.naics],
        ['Interest Reserve', w.interest_reserve],
        ['Account Monitoring Plan', w.account_monitoring_plan],
        ['SBA Loan', w.is_sba_loan],
        ['Environmental Exemption', w.env_exemption_applies],
        ['Loan Size', w.loan_size],
        ['Borrower TCE', w.borrower_tce],
        ['New Loan / Renewal with New Money', w.new_loan_or_renewal],
        ['Renewal w/o New Money', w.existing_loan_no_new_money],
        ['Secured with Real Estate', w.secured_real_estate],
        ['Env-Sensitive NAICS', w.env_sensitive_naics],
        ['Sells / Dispenses Fuel', w.fuel_dispenser],
        ['Environmental Concerns', w.env_concerns],
        ['Environmental Guidance', w.environmental_guidance?.guidance],
      ]);
    });
  },
};

const LOADERS = {
  lar: (id) => larApi.get(id),
  amp: (id) => ampApi.get(id),
  res: (id) => resApi.get(id),
  iaf: (id) => iafApi.get(id),
  lcw: (id) => lcwApi.get(id),
};

// PDF attachments are read so their pages can be appended. Other types cannot
// be drawn as pages in the browser, so they are embedded as files instead.
async function readAttachments(larId, PDFDocument) {
  const { data: files } = await attachmentApi.list(larId);
  return Promise.all([...files].reverse().map(async (file) => {
    const { data } = await attachmentApi.download(file.id);
    const bytes = await data.arrayBuffer();
    let source = null;
    if (file.file_type === 'application/pdf') {
      // Encrypted or damaged PDFs cannot be copied; they are embedded instead.
      source = await PDFDocument.load(bytes).catch(() => null);
    }
    return { file, bytes, source };
  }));
}

/**
 * Builds one PDF from the chosen tabs. `live` holds what is currently on screen
 * for a tab; the others are read from the saved record.
 */
export async function exportLarPackage({ larId, tabs, includeAttachments, live = {}, config }) {
  const { jsPDF, autoTable, PDFDocument } = await loadPdfLibs();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const out = createWriter(doc, autoTable, config);
  const money = (v) => formatCurrency(v, config.currency_symbol || '$');

  const { data: record } = await larApi.get(larId);
  const ref = record.ref_no;

  const chosen = PDF_TABS.filter((t) => tabs.includes(t.key));
  for (let i = 0; i < chosen.length; i++) {
    const { key, label } = chosen[i];
    const saved = key === 'lar' ? record : (await LOADERS[key](larId)).data;
    if (i > 0) doc.addPage();
    out.header(`${label} (${ref})`);
    RENDERERS[key](out, { ...saved, ...live[key] }, money);
  }

  const attachments = includeAttachments ? await readAttachments(larId, PDFDocument) : [];
  if (attachments.length) {
    if (chosen.length) doc.addPage();
    out.header(`Attachments (${ref})`);
    out.grid('Attached Files', ['File', 'Included as'], attachments.map((a) => [
      a.file.file_name,
      a.source ? 'Pages appended to this document' : 'Embedded file (open from your PDF reader\'s attachments panel)',
    ]));
  }

  const merged = await PDFDocument.load(doc.output('arraybuffer'));
  for (const { file, bytes, source } of attachments) {
    if (source) {
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
    } else {
      await merged.attach(bytes, file.file_name, { mimeType: file.file_type });
    }
  }

  const url = URL.createObjectURL(new Blob([await merged.save()], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${ref}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}
