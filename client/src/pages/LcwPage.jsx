import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import { Spinner, Alert, EmptyState } from '../components/common/Misc';
import { RowField, SelectField, TextField } from '../components/common/Field';
import { lcwApi, larApi } from '../services/api';
import { useConfig } from '../context/ConfigContext';
import PdfExportModal from '../components/common/PdfExportModal';
import { formatAmount } from '../utils/format';

// The answers that decide which environmental rule applies.
const ENV_FIELDS = [
  'is_sba_loan', 'env_exemption_applies', 'loan_size', 'borrower_tce', 'new_loan_or_renewal',
  'existing_loan_no_new_money', 'secured_real_estate', 'env_sensitive_naics', 'fuel_dispenser',
];

function Worksheet({ worksheet, index, onSave, envReference }) {
  const [data, setData] = useState(worksheet);
  const [guidance, setGuidance] = useState(worksheet.environmental_guidance);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(index === 0);

  const set = (key, value) => setData((prev) => ({ ...prev, [key]: value }));
  const money = (v) => formatAmount(v);

  const answers = JSON.stringify(Object.fromEntries(ENV_FIELDS.map((k) => [k, data[k]])));
  useEffect(() => {
    let current = true;
    // Short delay so typing an amount does not send a request per keystroke.
    const timer = setTimeout(() => {
      lcwApi.guidance(JSON.parse(answers))
        .then((res) => { if (current) setGuidance(res.data); })
        .catch(() => {});
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [answers]);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(data.id, data);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="section">
      <button
        type="button"
        className="section__header section__header--solid"
        style={{ width: '100%', border: 'none', textAlign: 'left' }}
        onClick={() => setOpen(o => !o)}
      >
        Loan {index + 1} (Loan Number: {worksheet.loan_number || '—'}) {open ? '▲' : '▼'}
      </button>

      {open && (
        <div className="section__body">
          <Section title="Loan & Borrower" solid align="left">
            <div className="form-grid form-grid--2" style={{ gap: 0 }}>
              <RowField label="Originating Bank"><input value={data.originating_bank || ''} readOnly disabled /></RowField>
              <RowField label="TCE Code (New Or Current)"><input value={data.tce_code || ''} readOnly disabled /></RowField>
              <RowField label="Loan Number (Current or New)"><input value={data.loan_number || ''} readOnly disabled /></RowField>
              <RowField label="TCE Relationship Name"><input value={data.tce_relationship_name || ''} readOnly disabled /></RowField>
              <RowField label="Total Loan Amount ($)"><input value={money(data.total_loan_amount)} readOnly disabled /></RowField>
              <RowField label="LOB / Branch"><input value={data.lob_branch || ''} readOnly disabled /></RowField>
              <RowField label="Relationship Review"><input value={data.relationship_review || ''} readOnly disabled /></RowField>
              <RowField label="Relationship Review Date">
                <input type="date" value={data.relationship_review_date?.slice(0, 10) || ''}
                  onChange={(e) => set('relationship_review_date', e.target.value)} />
              </RowField>
              <RowField label="Relationship Manager"><input value={data.relationship_manager || ''} readOnly disabled /></RowField>
              <RowField label="Proposed Risk Rating"><input value={data.proposed_risk_rating || ''} readOnly disabled /></RowField>
              <RowField label="SNC / Syndication / Participation"><input value={data.snc_syndication || ''} readOnly disabled /></RowField>
              <RowField label="Current Risk Rating"><input value={data.current_risk_rating || ''} readOnly disabled /></RowField>
              <RowField label="Serves As Annual Relationship Review"><input value={data.serves_as_annual_review || ''} readOnly disabled /></RowField>
              <RowField label="Next Annual Review Date"><input type="date" value={data.next_annual_review_date?.slice(0, 10) || ''} readOnly disabled /></RowField>
              <RowField label="Total Exposure Principal ($)"><input value={money(data.total_exposure_gbc_principal)} readOnly disabled /></RowField>
              <RowField label="Initial Interest Reserve Amount ($)"><input value={money(data.initial_interest_reserve_amount)} readOnly disabled /></RowField>
              <RowField label="Total Exposure Commit ($)"><input value={money(data.total_exposure_gbc_commit)} readOnly disabled /></RowField>
            </div>

            <div className="form-grid form-grid--2" style={{ marginTop: 12 }}>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Borrower</th><th>Annual Revenue ($) (Past Year)</th><th>Annual Revenue ($) (2nd Yr)</th></tr></thead>
                  <tbody>
                    {(worksheet.borrowers || []).map((b, i) => (
                      <tr key={i}>
                        <td>{b.borrower_name}</td>
                        <td className="col--currency">{money(b.annual_revenue_past_year)}</td>
                        <td className="col--currency">{money(b.annual_revenue_2nd_year)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Guarantor Name</th></tr></thead>
                  <tbody>
                    {(worksheet.guarantors || []).map((g, i) => (
                      <tr key={i}><td>{g.guarantor_name}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Section>

          <Section title="Special Loan Flags" solid align="left">
            <div className="form-grid form-grid--2" style={{ gap: 0 }}>
              <RowField label="Employee / Reg O / Non-Bank Executive Loan?"><input value={data.employee_reg_o || ''} readOnly disabled /></RowField>
              <RowField label="Bank Vendor"><input value={data.bank_vendor || ''} readOnly disabled /></RowField>
              <RowField label="Leveraged Loan?"><input value={data.leveraged_loan || ''} readOnly disabled /></RowField>
              <RowField label="ESOP Loan?"><input value={data.esop_loan || ''} readOnly disabled /></RowField>
              <RowField label="BEFD Borrower?"><input value={data.befd_borrower || ''} readOnly disabled /></RowField>
              <RowField label="HVCRE?"><input value={data.hvcre || ''} readOnly disabled /></RowField>
            </div>
          </Section>

          <Section title="Classification of Codes" solid align="left">
            <div className="form-grid form-grid--2" style={{ gap: 0 }}>
              <RowField label="Primary Collateral Type"><input value={data.primary_collateral_type || ''} readOnly disabled /></RowField>
              <RowField label="Secondary Collateral Type"><input value={data.secondary_collateral_type || ''} readOnly disabled /></RowField>
              <RowField label="Purpose Code"><input value={data.purpose_code || ''} readOnly disabled /></RowField>
              <RowField label="Product Type"><input value={data.product_type || ''} readOnly disabled /></RowField>
              <RowField label="Call Report Code"><input value={data.call_report_code || ''} readOnly disabled /></RowField>
              <RowField label="Concentration Code"><input value={data.concentration_code || ''} readOnly disabled /></RowField>
              <RowField label="GL Type">
                <input value={data.gl_type || ''} onChange={(e) => set('gl_type', e.target.value)} placeholder="Find items" />
              </RowField>
              <RowField label="NAICS"><input value={data.naics || ''} readOnly disabled /></RowField>
              <RowField label="Interest Reserve">
                <input value={data.interest_reserve || ''} onChange={(e) => set('interest_reserve', e.target.value)} placeholder="Enter text" />
              </RowField>
              <RowField label="Account Monitoring Plan (Attach)">
                <input value={data.account_monitoring_plan || ''} onChange={(e) => set('account_monitoring_plan', e.target.value)} placeholder="Enter text" />
              </RowField>
            </div>

            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="data-table">
                <thead><tr><th>Exception Name</th><th>Exception Action</th></tr></thead>
                <tbody>
                  {(worksheet.exceptions || []).length === 0 ? (
                    <tr>
                      <td colSpan={2} className="text-center muted">
                        No tracked credit exceptions on this loan.
                      </td>
                    </tr>
                  ) : (
                    worksheet.exceptions.map((e, i) => (
                      <tr key={i}><td>{e.exception_name}</td><td>{e.exception_action}</td></tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Environmental Due Diligence Guidance" solid align="left">
            <div className="form-grid form-grid--2">
              <SelectField label="Is this an SBA Loan?" options={['Yes', 'No']}
                value={data.is_sba_loan} onChange={(v) => set('is_sba_loan', v)} />
              <SelectField label="For Non-SBA loans, does an environmental exemption apply?" options={['Yes', 'No']}
                value={data.env_exemption_applies} onChange={(v) => set('env_exemption_applies', v)} />
              <TextField label="Loan Size" value={data.loan_size} onChange={(v) => set('loan_size', v)} placeholder="Enter text" />
              <TextField label="Borrower Total Credit Exposure (TCE)" value={data.borrower_tce}
                onChange={(v) => set('borrower_tce', v)} placeholder="Enter text" />
              <SelectField label="New Loan or Renewal with New Money?" options={['Yes', 'No']}
                value={data.new_loan_or_renewal} onChange={(v) => set('new_loan_or_renewal', v)} />
              <SelectField label="Existing Loan w/o New Money (Renewal Only)?" options={['Yes', 'No']}
                value={data.existing_loan_no_new_money} onChange={(v) => set('existing_loan_no_new_money', v)} />
              <SelectField label="Secured with Real Estate?" options={['Yes', 'No']}
                value={data.secured_real_estate} onChange={(v) => set('secured_real_estate', v)} />
              <SelectField label="Environmentally Sensitive NAICS Code?" options={['Yes', 'No']}
                value={data.env_sensitive_naics} onChange={(v) => set('env_sensitive_naics', v)} />
              <SelectField label="Does the business / tenant sell, supply or dispense fuel, gasoline, or heating oil?"
                options={['Yes', 'No']} value={data.fuel_dispenser} onChange={(v) => set('fuel_dispenser', v)} />
              <TextField label="Environmental concerns noted" value={data.env_concerns}
                onChange={(v) => set('env_concerns', v)} placeholder="Enter text" />
            </div>

            {guidance && (
              <Alert type="info">
                <strong>Guidance{guidance.rule ? ` (Rule ${guidance.rule})` : ''}:</strong> {guidance.guidance}
              </Alert>
            )}

            <div className="btn-bar">
              <button type="button" className="btn" onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </Section>

          <Section title="Environmental Logic Reference" solid align="left">
            <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7, fontSize: 13 }}>
              {envReference.map((line, i) => (
                <li key={i} className={`env-rule${guidance?.rule === i + 1 ? ' is-active' : ''}`}>{line}</li>
              ))}
            </ol>
          </Section>
        </div>
      )}
    </div>
  );
}

export default function LcwPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config } = useConfig();

  const [data, setData] = useState(null);
  const [refNo, setRefNo] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [lcwRes, larRes] = await Promise.all([lcwApi.get(id), larApi.get(id)]);
      setData(lcwRes.data);
      setRefNo(larRes.data.ref_no);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load the worksheet');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const saveWorksheet = async (worksheetId, payload) => {
    try {
      const { data: result } = await lcwApi.saveWorksheet(worksheetId, payload);
      setSuccess('Worksheet saved.');
      return result;
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save worksheet');
      return null;
    }
  };

  if (loading) return <Layout><Spinner /></Layout>;
  if (!data) return <Layout><Alert type="error">{error || 'Not found'}</Alert></Layout>;

  return (
    <Layout title={`Loan Code Worksheet (${refNo})`}>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <p className="muted" style={{ marginTop: 0 }}>
        One worksheet per loan on LAR Section 1, filled in from the saved request.
      </p>

      {(data.worksheets || []).length === 0 ? (
        <EmptyState>
          No loans yet. Add a loan in LAR Section 1 and save; its worksheet appears here.
        </EmptyState>
      ) : (
        data.worksheets.map((w, i) => (
          <Worksheet
            key={w.id}
            worksheet={w}
            index={i}
            onSave={saveWorksheet}
            envReference={data.envReference || []}
          />
        ))
      )}

      <div className="btn-bar">
        <button type="button" className="btn btn--secondary" onClick={() => setExporting(true)}>PDF</button>
        <button type="button" className="btn btn--ghost" onClick={() => navigate(`/lar/${id}/iaf`)}>Previous</button>
        <button type="button" className="btn" onClick={() => navigate('/dashboard')}>Dashboard</button>
      </div>

      {exporting && (
        <PdfExportModal larId={id} current="lcw" onClose={() => setExporting(false)} />
      )}
    </Layout>
  );
}
