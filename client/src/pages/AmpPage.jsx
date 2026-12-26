import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import RepeatableTable from '../components/common/RepeatableTable';
import { RowField } from '../components/common/Field';
import { Spinner, Alert } from '../components/common/Misc';
import { ampApi, larApi } from '../services/api';
import { useConfig } from '../context/ConfigContext';
import { useDropdowns } from '../context/DropdownContext';
import { addMonths } from '../utils/format';
import { exportGenericToPdf } from '../utils/pdf';

const REPORTING_COLUMNS = [
  { key: 'financial', label: 'Financial', type: 'select', listName: 'AMPFinancialType', placeholder: 'Find items' },
  { key: 'for_field', label: 'For', type: 'text', placeholder: 'For' },
  { key: 'quality', label: 'Quality', type: 'select', listName: 'AMPQuality', placeholder: 'Find items' },
  { key: 'frequency', label: 'Frequency', type: 'select', listName: 'AMPFrequency', placeholder: 'Find items' },
  { key: 'days', label: 'Days', type: 'text', placeholder: 'Days' },
  { key: 'period_end', label: 'Period End', type: 'select', listName: 'AMPPeriodEnd', placeholder: 'Find items' },
  { key: 'last_in_file', label: 'Last In File', type: 'date' },
  { key: 'next_due_date', label: 'Next Due Date', type: 'date' },
  { key: 'additional_comment', label: 'Addt. Comment', type: 'text', placeholder: 'Enter text' },
];

const COVENANT_COLUMNS = [
  { key: 'type', label: 'Type', type: 'select', listName: 'CovenantType', placeholder: 'Find items' },
  { key: 'ratio', label: 'Ratio', type: 'text', placeholder: 'Enter text' },
  { key: 'defined', label: 'Defined', type: 'text', placeholder: 'Enter text' },
  { key: 'when_measured', label: 'When Measured', type: 'text', placeholder: 'Enter text' },
];

export default function AmpPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config } = useConfig();
  const { options } = useDropdowns();

  const [amp, setAmp] = useState(null);
  const [reporting, setReporting] = useState([]);
  const [covenants, setCovenants] = useState([]);
  const [refNo, setRefNo] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ampRes, larRes] = await Promise.all([ampApi.get(id), larApi.get(id)]);
      setAmp(ampRes.data);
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
    setAmp((prev) => ({ lar_id: prev.lar_id, borrowerList: prev.borrowerList, guarantorList: prev.guarantorList }));
    setReporting([{}, {}]);
    setCovenants([{}, {}]);
  };

  const downloadPdf = () => {
    exportGenericToPdf({
      title: `Account Monitoring Plan (${refNo})`,
      config,
      sections: [
        { title: 'AMP Details', rows: [
          ['Last Annual Review', amp.last_annual_review],
          ['Next Annual Review', amp.next_annual_review],
          ['ACH Approval Date / LAR Date', amp.ach_approval_date],
          ['ACH Maturity/Annual Review Date', amp.ach_maturity_date],
          ['Facility #1', amp.facility_1],
          ['Facility #2', amp.facility_2],
          ['Facility #3', amp.facility_3],
          ['Facility #4', amp.facility_4],
          ['Guarantor(s)', amp.guarantors],
          ['Closing Requirements', amp.closing_requirements],
          ['Entity Type', amp.entity_type],
          ['Fiscal Year End', amp.fiscal_year_end],
        ]},
        { title: 'Financial Reporting', table: {
          head: ['Financial', 'For', 'Quality', 'Frequency', 'Days', 'Period End', 'Next Due Date'],
          body: reporting.map(r => [r.financial || '', r.for_field || '', r.quality || '',
            r.frequency || '', r.days || '', r.period_end || '', r.next_due_date || '']),
        }},
        { title: 'Financial Covenants', table: {
          head: ['Type', 'Ratio', 'Defined', 'When Measured'],
          body: covenants.map(c => [c.type || '', c.ratio || '', c.defined || '', c.when_measured || '']),
        }},
      ],
    });
  };

  if (loading) return <Layout><Spinner /></Layout>;
  if (!amp) return <Layout><Alert type="error">{error || 'Not found'}</Alert></Layout>;

  const facilityOptions = options('CollateralType');

  return (
    <Layout title={`Account Monitoring Plan (${refNo})`}>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <Section title="AMP Details">
        <div className="form-grid form-grid--2" style={{ gap: 0 }}>
          <RowField label="Last Annual Review">
            <input type="date" value={amp.last_annual_review?.slice(0, 10) || ''}
              onChange={(e) => setField('last_annual_review', e.target.value)} />
          </RowField>
          <RowField label="ACH Approval Date / LAR Date">
            <input type="date" value={amp.ach_approval_date?.slice(0, 10) || ''}
              onChange={(e) => setField('ach_approval_date', e.target.value)} />
          </RowField>

          <RowField label="Next Annual Review">
            <input type="date" value={amp.next_annual_review?.slice(0, 10) || ''}
              onChange={(e) => setField('next_annual_review', e.target.value)}
              title="Defaults to Last Annual Review + 12 months" />
          </RowField>
          <RowField label="ACH Maturity/Annual Review Date">
            <input type="date" value={amp.ach_maturity_date?.slice(0, 10) || ''}
              onChange={(e) => setField('ach_maturity_date', e.target.value)} />
          </RowField>

          {[1, 2, 3, 4].map((n) => (
            <RowField key={n} label={`Facility #${n}`}>
              <select value={amp[`facility_${n}`] || ''} onChange={(e) => setField(`facility_${n}`, e.target.value)}>
                <option value="">Find items</option>
                {facilityOptions.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            </RowField>
          ))}

          <RowField label="Guarantor(s)">
            <input value={amp.guarantors || ''} onChange={(e) => setField('guarantors', e.target.value)} placeholder="Enter text" />
          </RowField>
          <RowField label="Entity Type">
            <select value={amp.entity_type || ''} onChange={(e) => setField('entity_type', e.target.value)}>
              <option value="">Find items</option>
              {options('EntityType').map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </RowField>

          <RowField label="Closing Requirements">
            <input value={amp.closing_requirements || ''} onChange={(e) => setField('closing_requirements', e.target.value)} placeholder="Find items" />
          </RowField>
          <RowField label="Fiscal Year End">
            <input value={amp.fiscal_year_end || ''} onChange={(e) => setField('fiscal_year_end', e.target.value)} placeholder="Enter text" />
          </RowField>
        </div>
      </Section>

      <div className="form-grid form-grid--2">
        <Section title="Borrower List">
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
        </Section>

        <Section title="Guarantor List">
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
            <input value={amp.amp_rm || ''} onChange={(e) => setField('amp_rm', e.target.value)} />
          </RowField>
        </div>
      </Section>

      <div className="btn-bar">
        <button type="button" className="btn btn--secondary" onClick={downloadPdf}>PDF</button>
        <button type="button" className="btn btn--ghost" onClick={() => navigate(`/lar/${id}`)}>Prev</button>
        <button type="button" className="btn btn--ghost" onClick={clear}>Clear</button>
        <button type="button" className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn" onClick={() => navigate(`/lar/${id}/res`)}>Next</button>
      </div>
    </Layout>
  );
}
