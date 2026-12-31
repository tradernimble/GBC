import { useEffect, useState, useCallback, Fragment } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import RepeatableTable from '../components/common/RepeatableTable';
import { RowField } from '../components/common/Field';
import { Spinner, Alert } from '../components/common/Misc';
import { ampApi, larApi } from '../services/api';
import { useConfig } from '../context/ConfigContext';
import { useDropdowns } from '../context/DropdownContext';
import { addMonths, withCurrent } from '../utils/format';
import PdfExportModal from '../components/common/PdfExportModal';

const REPORTING_COLUMNS = [
  { key: 'financial', label: 'Financial', type: 'select', listName: 'AMPFinancialType', placeholder: 'Find items' },
  { key: 'for_field', label: 'For', type: 'select', listName: 'AMPFor', placeholder: 'Find items' },
  { key: 'quality', label: 'Quality', type: 'select', listName: 'AMPQuality', placeholder: 'Find items' },
  { key: 'frequency', label: 'Frequency', type: 'select', listName: 'AMPFrequency', placeholder: 'Find items' },
  { key: 'days', label: 'Days', type: 'select', listName: 'AMPDays', placeholder: 'Find items', width: 110 },
  { key: 'period_end', label: 'Period End', type: 'select', listName: 'AMPPeriodEnd', placeholder: 'Find items' },
  { key: 'last_in_file', label: 'Last In File', type: 'date' },
  { key: 'next_owe_date', label: 'Next Owe Date', type: 'date' },
  { key: 'next_due_date', label: 'Next Due Date', type: 'date' },
  { key: 'additional_comment', label: 'Addt. Comment', type: 'text', placeholder: 'Enter text' },
];

const COVENANT_COLUMNS = [
  { key: 'type', label: 'Type', type: 'select', listName: 'CovenantType', placeholder: 'Find items' },
  { key: 'ratio', label: 'Ratio', type: 'text', placeholder: 'Enter text' },
  { key: 'defined', label: 'Defined', type: 'text', placeholder: 'Enter text' },
  { key: 'when_measured', label: 'When Measured', type: 'text', placeholder: 'Enter text' },
];

// A labelled cell pair for .detail-grid. Both halves are direct children of the
// grid, so the row's columns stay on the same tracks as every other row.
function Cell({ label, children }) {
  return (
    <Fragment>
      <div className="detail-grid__label">{label}</div>
      <div className="detail-grid__value">{children}</div>
    </Fragment>
  );
}

export default function AmpPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config } = useConfig();
  const { options } = useDropdowns();

  const [amp, setAmp] = useState(null);
  const [reporting, setReporting] = useState([]);
  const [covenants, setCovenants] = useState([]);
  const [refNo, setRefNo] = useState('');
  const [managerName, setManagerName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ampRes, larRes] = await Promise.all([ampApi.get(id), larApi.get(id)]);
      // The Relationship Manager always follows LAR Section 1.
      const manager = larRes.data.relationship_manager_name || '';
      setManagerName(manager);
      setAmp({ ...ampRes.data, amp_rm: manager });
      setReporting(ampRes.data.financialReporting.length ? ampRes.data.financialReporting : [{}, {}]);
      setCovenants(ampRes.data.covenants.length ? ampRes.data.covenants : [{}, {}]);
      setRefNo(larRes.data.ref_no);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load the AMP');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Next Annual Review follows Last Annual Review by 12 months.
  const setField = (key, value) => {
    setAmp((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'last_annual_review' && value) {
        next.next_annual_review = addMonths(value, 12);
      }
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await ampApi.save(id, { ...amp, financialReporting: reporting, covenants });
      setSuccess('AMP saved.');
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save');
    } finally {
      setSaving(false);
    }
  };

  const clear = () => {
    setAmp((prev) => ({ amp_rm: managerName, lar_id: prev.lar_id, borrowerList: prev.borrowerList, guarantorList: prev.guarantorList }));
    setReporting([{}, {}]);
    setCovenants([{}, {}]);
  };

  if (loading) return <Layout><Spinner /></Layout>;
  if (!amp) return <Layout><Alert type="error">{error || 'Not found'}</Alert></Layout>;

  const dropdown = (key, listName) => (
    <select value={amp[key] || ''} onChange={(e) => setField(key, e.target.value)}>
      <option value="" disabled>Find items</option>
      {withCurrent(options(listName), amp[key]).map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  return (
    <Layout title={`Account Monitoring Plan (${refNo})`}>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <Section title="AMP Details">
        {/* One grid for the whole block: the facility rows used to divide their
            own width into three, so their columns lined up with nothing above
            or below them. Every cell now sits on the same four tracks. */}
        <div className="detail-grid">
          <Cell label="Last Annual Review">
            <input type="date" value={amp.last_annual_review?.slice(0, 10) || ''}
              onChange={(e) => setField('last_annual_review', e.target.value)} />
          </Cell>
          <Cell label="ACH Approval Date / LAR Date">
            <input type="date" value={amp.ach_approval_date?.slice(0, 10) || ''}
              onChange={(e) => setField('ach_approval_date', e.target.value)} />
          </Cell>

          <Cell label="Next Annual Review">
            <input type="date" value={amp.next_annual_review?.slice(0, 10) || ''}
              onChange={(e) => setField('next_annual_review', e.target.value)}
              title="Defaults to Last Annual Review + 12 months" />
          </Cell>
          <Cell label="ACH Maturity/Annual Review Date">
            <input type="date" value={amp.ach_maturity_date?.slice(0, 10) || ''}
              onChange={(e) => setField('ach_maturity_date', e.target.value)} />
          </Cell>

          {[1, 2, 3, 4].map((n) => (
            <Fragment key={n}>
              <div className="detail-grid__label">{`Facility #${n}`}</div>
              <div className="detail-grid__value">{dropdown(`facility_${n}`, 'CollateralType')}</div>
              <div className="detail-grid__value">{dropdown(`facility_${n}_secondary`, 'CollateralType')}</div>
              <div className="detail-grid__value">{dropdown(`facility_${n}_tertiary`, 'CollateralType')}</div>
            </Fragment>
          ))}

          <Cell label="Guarantor(s)">
            <input value={amp.guarantors || ''} onChange={(e) => setField('guarantors', e.target.value)} placeholder="Enter text" />
          </Cell>
          <Cell label="Entity Type">{dropdown('entity_type', 'EntityType')}</Cell>
          <Cell label="Closing Requirements">{dropdown('closing_requirements', 'ClosingRequirement')}</Cell>
          <Cell label="Fiscal Year End">
            <input value={amp.fiscal_year_end || ''} onChange={(e) => setField('fiscal_year_end', e.target.value)} placeholder="Enter text" />
          </Cell>
        </div>
      </Section>

      <div className="form-grid form-grid--2">
        <Section title="Borrower List">
          <div className="table-wrap">
            <table className="data-table">
              <tbody>
                {(amp.borrowerList || []).length === 0 && (
                  <tr><td className="muted">No borrowers on this request.</td></tr>
                )}
                {(amp.borrowerList || []).map((b, i) => (
                  <tr key={i}><td>{b.borrower_name}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Guarantor List">
          <div className="table-wrap">
            <table className="data-table">
              <tbody>
                {(amp.guarantorList || []).length === 0 && (
                  <tr><td className="muted">No guarantors on this request.</td></tr>
                )}
                {(amp.guarantorList || []).map((g, i) => (
                  <tr key={i}><td>{g.guarantor_name}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>

      <Section title="Financial Reporting Schedule" align="left">
        <RepeatableTable columns={REPORTING_COLUMNS} rows={reporting} onChange={setReporting} minRows={1} />
      </Section>

      <Section title="Financial Covenants" align="left">
        <RepeatableTable columns={COVENANT_COLUMNS} rows={covenants} onChange={setCovenants} minRows={1} />
      </Section>

      <Section title="Comments and Sign-Off" align="left">
        <div className="form-grid form-grid--2" style={{ gap: 0 }}>
          <RowField label="Comment">
            <input value={amp.amp_comment || ''} onChange={(e) => setField('amp_comment', e.target.value)} placeholder="Enter text" />
          </RowField>
          <RowField label="Date">
            <input type="date" value={amp.amp_date?.slice(0, 10) || ''} onChange={(e) => setField('amp_date', e.target.value)} />
          </RowField>
          <RowField label="Relationship Manager">
            <input value={amp.amp_rm || ''} readOnly disabled
              title="Taken from the Relationship Manager on LAR Section 1" />
          </RowField>
        </div>
      </Section>

      <div className="btn-bar">
        <button type="button" className="btn btn--secondary" onClick={() => setExporting(true)}>PDF</button>
        <button type="button" className="btn btn--ghost" onClick={() => navigate(`/lar/${id}`)}>Prev</button>
        <button type="button" className="btn btn--ghost" onClick={clear}>Clear</button>
        <button type="button" className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn" onClick={() => navigate(`/lar/${id}/res`)}>Next</button>
      </div>

      {exporting && (
        <PdfExportModal larId={id} current="amp" live={{ amp: { ...amp, financialReporting: reporting, covenants } }} onClose={() => setExporting(false)} />
      )}
    </Layout>
  );
}
