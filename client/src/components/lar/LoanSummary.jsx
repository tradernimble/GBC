import RepeatableTable from '../common/RepeatableTable';
import CurrencyInput from '../common/CurrencyInput';
import Section from '../common/Section';
import { RowField } from '../common/Field';
import { useDropdowns } from '../../context/DropdownContext';
import { formatCurrency, sum, withCurrent } from '../../utils/format';

const COLLATERAL_COLUMNS = [
  { key: 'collateral_description', label: 'Collateral Description', type: 'text' },
  { key: 'value', label: 'Value', type: 'currency' },
  { key: 'valuation_type', label: 'Valuation Type', type: 'select', listName: 'ValuationType' },
  { key: 'cost', label: 'Cost', type: 'currency' },
  { key: 'proposed_advance_rate', label: 'Proposed Adv Rate', type: 'number' },
  { key: 'prior_liens', label: 'Prior Liens', type: 'currency' },
  { key: 'net_margin_value', label: 'Net Margin Value', type: 'currency', readOnly: true },
  { key: 'net_margin_cost', label: 'Net Margin Cost', type: 'currency', readOnly: true },
  { key: 'valuation_date', label: 'Valuation Date', type: 'date' },
  { key: 'appraiser', label: 'Appraiser', type: 'text' },
];

const EXCEPTION_COLUMNS = [
  { key: 'exception_name', label: 'Exception Name', type: 'select', listName: 'ExceptionName' },
  { key: 'action', label: 'Action', type: 'select', listName: 'ExceptionAction' },
  { key: 'loan_number', label: 'Loan Number', type: 'text' },
  { key: 'compensating_factor', label: 'Compensating Factor', type: 'text', placeholder: 'Exception compensating' },
];

const YES_NO = ['Yes', 'No'];

// Net margined value/cost follow the advance rate less prior liens.
function withDerivedCollateral(rows) {
  return rows.map((row) => {
    const value = parseFloat(row.value) || 0;
    const cost = parseFloat(row.cost) || 0;
    const rate = parseFloat(row.proposed_advance_rate) || 0;
    const liens = parseFloat(row.prior_liens) || 0;
    return {
      ...row,
      net_margin_value: Math.round(((value * rate) / 100 - liens) * 100) / 100,
      net_margin_cost: Math.round(((cost * rate) / 100 - liens) * 100) / 100,
    };
  });
}

export default function LoanSummary({ loan, index, onChange, onAdd, onRemove, canRemove, disabled, currency }) {
  const { options } = useDropdowns();

  const set = (key, value) => {
    const next = { ...loan, [key]: value };
    if (key === 'total_loan_amount' || key === 'less_participation') {
      const total = parseFloat(next.total_loan_amount) || 0;
      const part = parseFloat(next.less_participation) || 0;
      next.net_gbc_loan_amount = Math.round((total - part) * 100) / 100;
    }
    onChange(next);
  };

  const collateral = withDerivedCollateral(loan.collateral || []);
  const setCollateral = (rows) => onChange({ ...loan, collateral: withDerivedCollateral(rows) });

  // Collateral types are chosen once per loan and kept on its first row.
  const setCollateralType = (key, value) => {
    const rows = collateral.length ? collateral : [{}];
    setCollateral(rows.map((r, i) => (i === 0 ? { ...r, [key]: value } : r)));
  };

  const collateralTotals = {
    collateral_description: 'Totals',
    value: formatCurrency(sum(collateral, 'value'), currency),
    cost: formatCurrency(sum(collateral, 'cost'), currency),
    prior_liens: formatCurrency(sum(collateral, 'prior_liens'), currency),
    net_margin_value: formatCurrency(sum(collateral, 'net_margin_value'), currency),
    net_margin_cost: formatCurrency(sum(collateral, 'net_margin_cost'), currency),
  };

  // Plain render helpers, not components, so inputs keep focus while typing.
  const row = (label, control, full) => (
    <div className={`row-field${full ? ' row-field--full' : ''}`}>
      <div className="row-field__label">{label}</div>
      <div className="row-field__value">{control}</div>
    </div>
  );

  const select = (key, choices) => (
    <select value={loan[key] || ''} onChange={(e) => set(key, e.target.value)} disabled={disabled}>
      <option value="">Select...</option>
      {withCurrent(Array.isArray(choices) ? choices : options(choices), loan[key])
        .map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  const input = (key, props = {}) => (
    <input value={loan[key] ?? ''} onChange={(e) => set(key, e.target.value)} disabled={disabled} {...props} />
  );

  const date = (key) => (
    <input type="date" value={loan[key] ? String(loan[key]).slice(0, 10) : ''}
      onChange={(e) => set(key, e.target.value)} disabled={disabled} />
  );

  const money = (key) => <CurrencyInput value={loan[key]} onChange={(v) => set(key, v)} disabled={disabled} />;

  const area = (key, rows = 3) => (
    <textarea rows={rows} value={loan[key] || ''} onChange={(e) => set(key, e.target.value)} disabled={disabled} />
  );

  const collateralTypeSelect = (key) => (
    <select value={collateral[0]?.[key] || ''} onChange={(e) => setCollateralType(key, e.target.value)} disabled={disabled}>
      <option value="">Select...</option>
      {withCurrent(options('CollateralType'), collateral[0]?.[key]).map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  return (
    <Section title={`Loan ${index + 1} Summary`}>
      <div className="loan-grid">
        {row('Loan Request', select('loan_request', 'LoanRequest'))}
        {row('Loan Number', input('loan_number'))}
        {row('Loan Type', select('loan_type', 'LoanType'))}
        {row('Total Loan Amount', money('total_loan_amount'))}
        {row('Loan Description', select('loan_description', 'LoanDescription'), true)}
        {row('Current Risk Rating', select('current_risk_rating', 'RiskRating'))}
        {row('Proposed Risk Rating', select('proposed_risk_rating', 'RiskRating'))}
        {row('Less Participation (-)', money('less_participation'))}
        {row('SNC/Syndication/Participation', select('snc_syndication_participation', 'SNCParticipation'))}
        {row('Net Loan Amount', (
          <input value={formatCurrency(loan.net_gbc_loan_amount, currency)} readOnly disabled
            title="Total Loan Amount less Participation" />
        ))}
        {row('Participant Bank(s)', input('participant_banks'))}
        {row('Loan Purpose / Summary of Request', input('loan_purpose'), true)}
        {row('Repayment Terms', input('repayment_terms'))}
        {row('Term / Maturity', input('term_maturity'))}
        {row('Source Of Repayment - Primary', input('source_repayment_primary'))}
        {row('Secondary', input('source_repayment_secondary'))}
        {row('Interest Reserve', select('interest_reserve', 'InterestReserve'))}
        {row('Initial Interest Reserve Amt.', money('initial_interest_reserve_amt'))}
      </div>

      <div className="loan-grid loan-grid--3">
        {row('Interest Rate (%)', input('interest_rate', { type: 'number', step: '0.0001' }))}
        {row('Index', select('interest_rate_index', 'InterestRateIndex'))}
        {row('Fixed Or Floating', select('fixed_or_floating', 'FixedOrFloating'))}
        {row('Loan Fees', money('loan_fees'))}
        {row('Employee / Reg O', select('employee_or_reg_o', 'EmployeeRegO'))}
        {row('Bank Vendor', select('bank_vendor', 'BankVendor'))}
        {row('Leveraged Loan', select('leveraged_loan', YES_NO))}
        {row('ESOP Loan', select('esop_loan', YES_NO))}
        {row('Spread', input('spread', { placeholder: 'Enter text' }))}
        {row('BEFD Borrower', select('befd_borrower', YES_NO))}
        {row('Purpose Code', select('purpose_code', 'PurposeCode'))}
        {row('Appraiser', input('appraiser'))}
      </div>

      <div className="loan-subheader">Collateral Section</div>
      <div className="loan-grid">
        {row('Collateral Type Primary', collateralTypeSelect('collateral_type_primary'))}
        {row('Collateral Type Secondary', collateralTypeSelect('collateral_type_secondary'))}
      </div>
      <RepeatableTable
        columns={COLLATERAL_COLUMNS}
        rows={collateral}
        onChange={setCollateral}
        minRows={0}
        disabled={disabled}
        totals={collateral.length > 0 ? collateralTotals : null}
        showAddButton={collateral.length === 0}
        addLabel="Add Collateral"
      />
      <div className="loan-grid">
        {row('Combined LTV (%)', input('combined_ltv', { type: 'number', step: '0.01' }))}
        {row('Combined LTC (%)', input('combined_ltc', { type: 'number', step: '0.01' }))}
        {row('Key Financial Metrics', select('key_financial_metric', 'KeyFinancialMetric'))}
        {row('Metric Value', input('key_financial_metric_value', { type: 'number', step: '0.01' }))}
        {row('NOI Source (non-OORE only)', select('noi_source_date', 'NOISource'))}
        {row('NOI Date', date('noi_date'))}
        {row('1st Lien 1-4 SFR (Y/N)', select('first_lien_sfr', YES_NO))}
        {row('Cap Rate (Non-OORE)', input('cap_rate', { placeholder: 'Enter cap rate' }))}
      </div>

      <div className="loan-subheader">Other Loan Information</div>
      <div className="form-grid form-grid--2">
        <RowField label="Additional Comments:">{area('additional_comments')}</RowField>
        <RowField label="Environmental Concerns Noted:">{area('environmental_concerns')}</RowField>
      </div>
      <RowField label="Condition to close:">{area('conditions_to_close', 4)}</RowField>
      <div className="loan-grid loan-grid--3">
        {row('Product Type', select('product_type', 'ProductType'))}
        {row('Call Report Type', select('call_report_type', 'CallReportType'))}
        {row('Concentration Code', select('concentration_code', 'ConcentrationCode'))}
        {row('NAICS', select('naics', 'NAICS'))}
        {row('HVCRE', select('hvcre', YES_NO))}
        {row('Env Question', select('env_question', 'EnvQuestion'))}
      </div>

      <div className="loan-subheader">Tracked Credit Exception</div>
      <RepeatableTable
        columns={EXCEPTION_COLUMNS}
        rows={loan.exceptions || []}
        onChange={(rows) => onChange({ ...loan, exceptions: rows })}
        minRows={0}
        disabled={disabled}
        showAddButton={(loan.exceptions || []).length === 0}
        addLabel="Add Exception"
      />

      {!disabled && (
        <div className="btn-bar">
          <button type="button" className="btn btn--secondary btn--sm" onClick={onAdd}>Add Loan</button>
          <button type="button" className="btn btn--danger btn--sm" onClick={onRemove} disabled={!canRemove}>
            Remove
          </button>
        </div>
      )}
    </Section>
  );
}
