import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import { Spinner, Alert } from '../components/common/Misc';
import { TextField, DateField, SelectField, TextArea } from '../components/common/Field';
import { iafApi, larApi } from '../services/api';
import { useConfig } from '../context/ConfigContext';
import { formatIsoDate } from '../utils/format';
import { exportGenericToPdf } from '../utils/pdf';

// Terms whose "As Originally Approved" value comes from the selected loan in Section 1.
const LOAN_MAPPED_TERMS = {
  'Fee': 'loan_fees',
  'Maturity': 'term_maturity',
  'LTV': 'combined_ltv',
  'LTC': 'combined_ltc',
  'Interest Reserve': 'interest_reserve',
};

export default function IafPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config } = useConfig();

  const [iaf, setIaf] = useState(null);
  const [items, setItems] = useState([]);
  const [source, setSource] = useState(null);
  const [refNo, setRefNo] = useState('');
  const [selectedLoan, setSelectedLoan] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [iafRes, larRes] = await Promise.all([iafApi.get(id), larApi.get(id)]);
      const data = iafRes.data;
      setSource(data.source);
      setItems(data.summaryItems);
      setRefNo(larRes.data.ref_no);

      // Seed header fields from LAR Section 1 when the IAF has not been created yet.
      setIaf(data.exists ? data : {
        lar_id: id,
        lob_branch: data.source.lob_branch,
        current_risk_rating: data.source.current_risk_rating,
        proposed_risk_rating: data.source.proposed_risk_rating,
        rm: data.source.rm,
        original_lar_date: formatIsoDate(data.source.original_lar_date),
        original_lar_approval_date: formatIsoDate(data.source.original_lar_approval_date),
        sponsor: data.source.multipleBorrowers ? '' : (data.source.borrowers[0] || ''),
      });
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load the IAF');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const setField = (key, value) => setIaf((prev) => ({ ...prev, [key]: value }));

  const setItem = (index, key, value) =>
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, [key]: value } : it)));

  // Selecting a loan fills the "As Originally Approved" column from that loan's Section 1 values.
  const onSelectLoan = (loanNumber) => {
    setSelectedLoan(loanNumber);
    const loan = source?.loans.find(l => l.loan_number === loanNumber);
    if (!loan) return;

    setItems((prev) => prev.map((item) => {
      if (item.term_name === 'Borrower') {
        return { ...item, as_originally_approved: source.borrowers.join(', ') };
      }
      if (item.term_name === 'Loan or FAC#') {
        return { ...item, as_originally_approved: loan.loan_number || '' };
      }
      const field = LOAN_MAPPED_TERMS[item.term_name];
      if (field) {
        return { ...item, as_originally_approved: loan[field] != null ? String(loan[field]) : '' };
      }
      return item;
    }));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await iafApi.save(id, { ...iaf, summaryItems: items });
      setSuccess('IAF saved.');
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save');
    } finally {
      setSaving(false);
    }
  };

  const downloadPdf = () => {
    exportGenericToPdf({
      title: `Interim Action Form (${refNo})`,
      config,
      sections: [
        { title: 'Borrower Information', rows: [
          [source?.multipleBorrowers ? 'Sponsor' : 'Borrower', iaf.sponsor],
          ['Address', iaf.address],
          ['LOB Branch', iaf.lob_branch],
          ['Date', iaf.iaf_date],
          ['Current Risk Rating', iaf.current_risk_rating],
          ['Proposed Risk Rating', iaf.proposed_risk_rating],
          ['RM', iaf.rm],
          ['Original LAR Date', iaf.original_lar_date],
          ['Original LAR Approval Date', iaf.original_lar_approval_date],
          ['BEFD Borrower', iaf.befd_borrower],
        ]},
        { title: 'Summary Overview', table: {
          head: ['Terms', 'As Originally Approved', 'Proposed'],
          body: items.map(i => [i.term_name, i.as_originally_approved || '', i.proposed || '']),
        }},
        { title: 'Justification', rows: [['Justification', iaf.justification]] },
        { title: 'Approval', rows: [
          ['Relationship Manager', iaf.approval_rm],
          ['Approver', iaf.approver],
          ['Approver Date', iaf.approver_date],
        ]},
      ],
    });
  };

  if (loading) return <Layout><Spinner /></Layout>;
  if (!iaf) return <Layout><Alert type="error">{error || 'Not found'}</Alert></Layout>;

  return (
    <Layout title={`Interim Action Form (${refNo})`}>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      {!source?.original_lar_date && (
        <Alert type="info">
          An Interim Action Form documents changes to an already-submitted LAR. Submit the LAR first so the
          original LAR and approval dates can be recorded.
        </Alert>
      )}

      <Section title="Borrower Information" solid>
        <div className="form-grid form-grid--3">
          <div>
            <TextField
              label={source?.multipleBorrowers ? 'Sponsor' : 'Borrower'}
              value={iaf.sponsor}
              onChange={(v) => setField('sponsor', v)}
              hint={source?.multipleBorrowers ? 'Multiple borrowers on this LAR — enter the sponsor.' : undefined}
            />
            <div style={{ height: 10 }} />
            <TextArea label="Address" value={iaf.address} onChange={(v) => setField('address', v)} />
          </div>
          <div>
            <TextField label="LOB Branch" value={iaf.lob_branch} onChange={(v) => setField('lob_branch', v)} />
            <div style={{ height: 10 }} />
            <SelectField label="Current Risk Rating" listName="RiskRating"
              value={iaf.current_risk_rating} onChange={(v) => setField('current_risk_rating', v)} />
            <div style={{ height: 10 }} />
            <SelectField label="Proposed Risk Rating" listName="RiskRating"
              value={iaf.proposed_risk_rating} onChange={(v) => setField('proposed_risk_rating', v)} />
          </div>
          <div>
            <DateField label="Date" value={iaf.iaf_date} onChange={(v) => setField('iaf_date', v)} />
            <div style={{ height: 10 }} />
            <TextField label="RM" value={iaf.rm} onChange={(v) => setField('rm', v)} />
          </div>
        </div>

        <div className="form-grid form-grid--3" style={{ marginTop: 12 }}>
          <DateField label="Original LAR Date" value={iaf.original_lar_date}
            onChange={(v) => setField('original_lar_date', v)} />
          <DateField label="Original LAR Approval Date" value={iaf.original_lar_approval_date}
            onChange={(v) => setField('original_lar_approval_date', v)} />
          <SelectField label="BEFD Borrower" options={['Yes', 'No']}
            value={iaf.befd_borrower} onChange={(v) => setField('befd_borrower', v)} />
        </div>
      </Section>

      <Section title="Summary Overview" solid>
        <div style={{ marginBottom: 12, maxWidth: 320 }}>
          <SelectField
            label="Load originally approved values from loan"
            options={(source?.loans || []).map(l => l.loan_number).filter(Boolean)}
            value={selectedLoan}
            onChange={onSelectLoan}
            placeholder="Select a loan…"
          />
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '25%' }}>TERMS</th>
                <th>AS ORIGINALLY APPROVED</th>
                <th>PROPOSED</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={item.term_name}>
                  <td>{item.term_name}</td>
                  <td>
                    <input
                      value={item.as_originally_approved || ''}
                      onChange={(e) => setItem(index, 'as_originally_approved', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      value={item.proposed || ''}
                      onChange={(e) => setItem(index, 'proposed', e.target.value)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Justification" solid>
        <TextArea
          rows={5}
          value={iaf.justification}
          onChange={(v) => setField('justification', v)}
          placeholder="Enter justification for material changes"
        />
      </Section>

      <Section title="Approval" solid>
        <div className="form-grid form-grid--3">
          <TextField label="Relationship Manager" value={iaf.approval_rm}
            onChange={(v) => setField('approval_rm', v)} placeholder="Enter text" />
          <TextField label="Approver" value={iaf.approver}
            onChange={(v) => setField('approver', v)} placeholder="Enter text" />
          <DateField label="Approver Date" value={iaf.approver_date}
            onChange={(v) => setField('approver_date', v)} />
        </div>
        <div className="field__hint" style={{ marginTop: 8 }}>
          Subsequent IAFs do not require RM approval. They require Senior Credit Officer approval and,
          where applicable, the same final authority as the original LAR.
        </div>
      </Section>

      <div className="btn-bar">
        <button type="button" className="btn btn--secondary" onClick={downloadPdf}>PDF</button>
        <button type="button" className="btn btn--ghost" onClick={() => navigate(`/lar/${id}/res`)}>Previous</button>
        <button type="button" className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn" onClick={() => navigate(`/lar/${id}/lcw`)}>Next</button>
      </div>
    </Layout>
  );
}
