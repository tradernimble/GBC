import Section from '../common/Section';
import RepeatableTable from '../common/RepeatableTable';
import { RowField, SelectField } from '../common/Field';
import { useDropdowns } from '../../context/DropdownContext';
import { formatCurrency, sum } from '../../utils/format';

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

export default function LoanSummary({ loan, index, onChange, onRemove, canRemove, disabled, currency }) {
  const { options } = useDropdowns();

  const set = (key, value) => {
    const next = { ...loan, [key]: value };
    if (key === 'total_loan_amount' || key === 'less_participation') {
      const total = parseFloat(key === 'total_loan_amount' ? value : loan.total_loan_amount) || 0;
      const part = parseFloat(key === 'less_participation' ? value : loan.less_participation) || 0;
      next.net_gbc_loan_amount = Math.round((total - part) * 100) / 100;
    }
    onChange(next);
  };

  const collateral = withDerivedCollateral(loan.collateral || []);

  const setCollateral = (rows) => onChange({ ...loan, collateral: withDerivedCollateral(rows) });
  const setExceptions = (rows) => onChange({ ...loan, exceptions: rows });

  const collateralTotals = {
    collateral_description: 'Totals',
    value: formatCurrency(sum(collateral, 'value'), currency),
    cost: formatCurrency(sum(collateral, 'cost'), currency),
    prior_liens: formatCurrency(sum(collateral, 'prior_liens'), currency),
    net_margin_value: formatCurrency(sum(collateral, 'net_margin_value'), currency),
    net_margin_cost: formatCurrency(sum(collateral, 'net_margin_cost'), currency),
  };

  const isCRE = /commercial|cre|real estate/i.test(loan.loan_description || loan.product_type || '');

  return (
    <Section title={`Loan ${index + 1} Summary`}>
      <div className="form-grid form-grid--2" style={{ gap: 0 }}>
        <RowField label="Loan Request">
          <select value={loan.loan_request || ''} onChange={(e) => set('loan_request', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('LoanRequest').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>
        <RowField label="Loan Number">
          <input value={loan.loan_number || ''} onChange={(e) => set('loan_number', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="Loan Type">
          <select value={loan.loan_type || ''} onChange={(e) => set('loan_type', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('LoanType').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>
        <RowField label="Total Loan Amount">
          <input type="number" step="0.01" value={loan.total_loan_amount ?? ''}
            onChange={(e) => set('total_loan_amount', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="Loan Description">
          <select value={loan.loan_description || ''} onChange={(e) => set('loan_description', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('LoanDescription').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>
        <RowField label="Current Risk Rating">
          <select value={loan.current_risk_rating || ''} onChange={(e) => set('current_risk_rating', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('RiskRating').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>

        <RowField label="Proposed Risk Rating">
          <select value={loan.proposed_risk_rating || ''} onChange={(e) => set('proposed_risk_rating', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('RiskRating').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>
        <RowField label="Less Participation (-)">
          <input type="number" step="0.01" value={loan.less_participation ?? ''}
            onChange={(e) => set('less_participation', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="SNC/Syndication/Participation">
          <select value={loan.snc_syndication_participation || ''}
            onChange={(e) => set('snc_syndication_participation', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('SNCParticipation').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>
        <RowField label="Net Loan Amount">
          <input value={loan.net_gbc_loan_amount ?? ''} readOnly disabled
            title="Total Loan Amount less Participation" />
        </RowField>

        {loan.snc_syndication_participation === 'Yes' && (
          <RowField label="Participant Bank(s)">
            <input value={loan.participant_banks || ''} onChange={(e) => set('participant_banks', e.target.value)} disabled={disabled} />
          </RowField>
        )}

        <RowField label="Loan Purpose / Summary of Request">
          <input value={loan.loan_purpose || ''} onChange={(e) => set('loan_purpose', e.target.value)} disabled={disabled} />
        </RowField>
        <RowField label="Repayment Terms">
          <input value={loan.repayment_terms || ''} onChange={(e) => set('repayment_terms', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="Term / Maturity">
          <input value={loan.term_maturity || ''} onChange={(e) => set('term_maturity', e.target.value)} disabled={disabled} />
        </RowField>
        <RowField label="Source Of Repayment - Primary">
          <input value={loan.source_repayment_primary || ''} onChange={(e) => set('source_repayment_primary', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="Source Of Repayment - Secondary">
          <input value={loan.source_repayment_secondary || ''} onChange={(e) => set('source_repayment_secondary', e.target.value)} disabled={disabled} />
        </RowField>
        <RowField label="Interest Reserve">
          <select value={loan.interest_reserve || ''} onChange={(e) => set('interest_reserve', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('InterestReserve').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>

        {loan.interest_reserve?.startsWith('Yes') && (
          <RowField label="Initial Interest Reserve Amt.">
            <input type="number" step="0.01" value={loan.initial_interest_reserve_amt ?? ''}
              onChange={(e) => set('initial_interest_reserve_amt', e.target.value)} disabled={disabled} />
          </RowField>
        )}

        <RowField label="Interest Rate">
          <input type="number" step="0.0001" value={loan.interest_rate ?? ''}
            onChange={(e) => set('interest_rate', e.target.value)} disabled={disabled} />
        </RowField>
        <RowField label="Index">
          <input value={loan.interest_rate_index || ''} onChange={(e) => set('interest_rate_index', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="Fixed Or Floating">
          <select value={loan.fixed_or_floating || ''} onChange={(e) => set('fixed_or_floating', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('FixedOrFloating').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>
        <RowField label="Loan Fees">
          <input type="number" step="0.01" value={loan.loan_fees ?? ''}
            onChange={(e) => set('loan_fees', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="Spread">
          <input value={loan.spread || ''} onChange={(e) => set('spread', e.target.value)} disabled={disabled} placeholder="Enter text" />
        </RowField>
        <RowField label="Employee / Reg O">
          <select value={loan.employee_or_reg_o || ''} onChange={(e) => set('employee_or_reg_o', e.target.value)} disabled={disabled}>
            <option value="">Select...</option>
            {options('EmployeeRegO').map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </RowField>

        <RowField label="Bank Vendor">
          <input value={loan.bank_vendor || ''} onChange={(e) => set('bank_vendor', e.target.value)} disabled={disabled} />
        </RowField>
        <RowField label="Appraiser">
          <input value={loan.appraiser || ''} onChange={(e) => set('appraiser', e.target.value)} disabled={disabled} />
        </RowField>

        <RowField label="Leveraged Loan">
          <select value={loan.leveraged_loan || ''} onChange={(e) => set('leveraged_loan', e.target.value)} disabled={disabled}>
            <option value="">Select...</option><option value="Yes">Yes</option><option value="No">No</option>
          </select>
        </RowField>
        <RowField label="ESOP Loan">
          <select value={loan.esop_loan || ''} onChange={(e) => set('esop_loan', e.target.value)} disabled={disabled}>
            <option value="">Select...</option><option value="Yes">Yes</option><option value="No">No</option>
          </select>
        </RowField>

        <RowField label="BEFD Borrower">
          <select value={loan.befd_borrower || ''} onChange={(e) => set('befd_borrower', e.target.value)} disabled={disabled}>
            <option value="">Select...</option><option value="Yes">Yes</option><option value="No">No</option>
          </select>
        </RowField>
        <RowField label="Purpose Code">
          <input value={loan.purpose_code || ''} onChange={(e) => set('purpose_code', e.target.value)} disabled={disabled} />
        </RowField>
      </div>

      {/* Collateral */}
      <div style={{ marginTop: 16 }}>
        <Section title="Collateral Section">
          <div className="form-grid form-grid--2" style={{ gap: 0, marginBottom: 12 }}>
            <RowField label="Collateral Type Primary">
              <select value={loan.collateral_type_primary || collateral[0]?.collateral_type_primary || ''}
                onChange={(e) => {
                  const rows = collateral.length ? collateral : [{}];
                  setCollateral(rows.map((r, i) => i === 0 ? { ...r, collateral_type_primary: e.target.value } : r));
                }} disabled={disabled}>
                <option value="">Select...</option>
                {options('CollateralType').map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </RowField>
            <RowField label="Collateral Type Secondary">
              <select value={collateral[0]?.collateral_type_secondary || ''}
                onChange={(e) => {
                  const rows = collateral.length ? collateral : [{}];
                  setCollateral(rows.map((r, i) => i === 0 ? { ...r, collateral_type_secondary: e.target.value } : r));
                }} disabled={disabled}>
                <option value="">Select...</option>
                {options('CollateralType').map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </RowField>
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

          <div className="form-grid form-grid--2" style={{ gap: 0, marginTop: 12 }}>
            <RowField label="Combined LTV">
              <input type="number" step="0.01" value={loan.combined_ltv ?? ''}
                onChange={(e) => set('combined_ltv', e.target.value)} disabled={disabled} />
            </RowField>
            <RowField label="Combined LTC">
              <input type="number" step="0.01" value={loan.combined_ltc ?? ''}
                onChange={(e) => set('combined_ltc', e.target.value)} disabled={disabled} />
            </RowField>

            <RowField label="Key Financial Metrics">
              <select value={loan.key_financial_metric || ''} onChange={(e) => set('key_financial_metric', e.target.value)} disabled={disabled}>
                <option value="">Select...</option>
                {options('KeyFinancialMetric').map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </RowField>
            <RowField label="Metric Value">
              <input type="number" step="0.01" value={loan.key_financial_metric_value ?? ''}
                onChange={(e) => set('key_financial_metric_value', e.target.value)} disabled={disabled} />
            </RowField>

            {isCRE && (
              <>
                <RowField label="NOI Source/Date (non-OORE only)">
                  <select value={loan.noi_source_date || ''} onChange={(e) => set('noi_source_date', e.target.value)} disabled={disabled}>
                    <option value="">Select...</option>
                    {options('NOISource').map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </RowField>
                <RowField label="Cap Rate (Non-OORE)">
                  <input value={loan.cap_rate || ''} onChange={(e) => set('cap_rate', e.target.value)} disabled={disabled} />
                </RowField>
              </>
            )}

            <RowField label="1st Lien 1-4 SFR (Y/N)">
              <select value={loan.first_lien_sfr || ''} onChange={(e) => set('first_lien_sfr', e.target.value)} disabled={disabled}>
                <option value="">Select...</option><option value="Yes">Yes</option><option value="No">No</option>
              </select>
            </RowField>
          </div>
        </Section>
      </div>

      {/* Loan coding */}
      <Section title="Loan Coding">
        <div className="form-grid form-grid--2" style={{ gap: 0 }}>
          <RowField label="Product Type">
            <input value={loan.product_type || ''} onChange={(e) => set('product_type', e.target.value)} disabled={disabled} />
          </RowField>
          <RowField label="Call Report Type">
            <input value={loan.call_report_type || ''} onChange={(e) => set('call_report_type', e.target.value)} disabled={disabled} />
          </RowField>
          <RowField label="Concentration Code">
            <input value={loan.concentration_code || ''} onChange={(e) => set('concentration_code', e.target.value)} disabled={disabled} />
          </RowField>
          <RowField label="NAICS">
            <input value={loan.naics || ''} onChange={(e) => set('naics', e.target.value)} disabled={disabled} />
          </RowField>
          <RowField label="HVCRE">
            <select value={loan.hvcre || ''} onChange={(e) => set('hvcre', e.target.value)} disabled={disabled}>
              <option value="">Select...</option><option value="Yes">Yes</option><option value="No">No</option>
            </select>
          </RowField>
          <RowField label="Env Question">
            <input value={loan.env_question || ''} onChange={(e) => set('env_question', e.target.value)} disabled={disabled} />
          </RowField>
        </div>
      </Section>

      {/* Tracked exceptions */}
      <Section title="Tracked Credit Exception">
        <RepeatableTable
          columns={EXCEPTION_COLUMNS}
          rows={loan.exceptions || []}
          onChange={setExceptions}
          minRows={0}
          disabled={disabled}
          showAddButton={(loan.exceptions || []).length === 0}
          addLabel="Add Exception"
        />
      </Section>

      {!disabled && canRemove && (
        <div className="btn-bar">
          <button type="button" className="btn btn--danger btn--sm" onClick={onRemove}>
            Remove Loan {index + 1}
          </button>
        </div>
      )}
    </Section>
  );
}
