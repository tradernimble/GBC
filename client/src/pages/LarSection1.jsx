import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import RepeatableTable from '../components/common/RepeatableTable';
import LoanSummary from '../components/lar/LoanSummary';
import ApprovalPanel from '../components/approval/ApprovalPanel';
import AttachmentPanel from '../components/common/AttachmentPanel';
import { SelectField, TextField, CurrencyField, TextArea, YesNoField } from '../components/common/Field';
import { Spinner, Alert, StatusPill } from '../components/common/Misc';
import { larApi, userApi } from '../services/api';
import { useConfig } from '../context/ConfigContext';
import { exportLarToPdf } from '../utils/pdf';

const BORROWER_COLUMNS = [
  { key: 'borrower_name', label: 'Borrower Name', type: 'text' },
  { key: 'annual_revenue_prior', label: 'Annual Revenue ($) (Prior Year Actual)', type: 'currency' },
  { key: 'annual_revenue_2yr_prior', label: 'Annual Revenue ($) (2 Years Prior Actual)', type: 'currency' },
  { key: 'type_of_entity', label: 'Type of entity', type: 'select', listName: 'EntityType' },
  { key: 'ofac_alert', label: 'OFAC Alert', type: 'select', listName: 'OFACAlert' },
];

const GUARANTOR_COLUMNS = [
  { key: 'guarantor_name', label: 'Guarantor Name', type: 'text' },
  { key: 'guarantee_type', label: 'Guarantee Type', type: 'select', listName: 'GuaranteeType' },
  { key: 'ofac_alert', label: 'OFAC Alert', type: 'select', listName: 'OFACAlert' },
];

const EMPTY_LOAN = {
  loan_number: '', loan_request: '', loan_type: '', total_loan_amount: '',
  less_participation: '', net_gbc_loan_amount: '', collateral: [], exceptions: [],
};

export default function LarSection1() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { config } = useConfig();

  const [lar, setLar] = useState(null);
  const [borrowers, setBorrowers] = useState([]);
  const [guarantors, setGuarantors] = useState([]);
  const [loans, setLoans] = useState([]);
  const [signatures, setSignatures] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const readOnly = lar?.status === 'Approved';

  // StrictMode runs effects twice in dev; without this the draft is created twice.
  const creating = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [larRes, mgrRes] = await Promise.all([
        larApi.get(id),
        userApi.getRelationshipManagers(),
      ]);
      setLar(larRes.data);
      setBorrowers(larRes.data.borrowers.length ? larRes.data.borrowers : [{ borrower_name: '' }]);
      setGuarantors(larRes.data.guarantors.length ? larRes.data.guarantors : [{ guarantor_name: '' }]);
      setLoans(larRes.data.loans.length ? larRes.data.loans : [{ ...EMPTY_LOAN }]);
      setSignatures(larRes.data.signatures);
      setManagers(mgrRes.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load the request');
    } finally {
      setLoading(false);
    }
  }, [id]);

  // "New" has no record yet: create a draft, then route to its real id.
  // `/lar/new` is a static route, so useParams() gives no id there; `/lar/:id`
  // would give the literal 'new'. Treat both as "create a draft".
  useEffect(() => {
    if (!id || id === 'new') {
      if (creating.current) return;
      creating.current = true;
      larApi.create({ status: 'Draft' })
        .then(({ data }) => navigate(`/lar/${data.id}`, { replace: true }))
        .catch((err) => {
          creating.current = false;
          setError(err.response?.data?.error || 'Unable to create request');
          setLoading(false);
        });
      return;
    }
    load();
  }, [id, load, navigate]);

  const setField = (key, value) => setLar((prev) => ({ ...prev, [key]: value }));

  // The picker lists current relationship managers. A record assigned before
  // someone changed roles — or before this list was filtered — would otherwise
  // show blank and lose its manager on the next save, so keep whoever is
  // already on the record as an option even if they no longer qualify.
  const managerOptions = (() => {
    const options = managers.map(m => ({ value: m.id, label: m.full_name }));
    const assignedId = lar?.relationship_manager_id;
    if (assignedId && !options.some(o => o.value === assignedId)) {
      options.unshift({
        value: assignedId,
        label: `${lar.relationship_manager_name || 'Previously assigned'} (no longer a relationship manager)`,
      });
    }
    return options;
  })();

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await larApi.update(id, lar);
      await larApi.saveBorrowers(id, borrowers.filter(b => b.borrower_name));
      await larApi.saveGuarantors(id, guarantors.filter(g => g.guarantor_name));
      await larApi.saveLoans(id, loans);
      await larApi.saveSignatures(id, signatures);
      setSuccess('Saved.');
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save');
    } finally {
      setSaving(false);
    }
  };

  const updateLoan = (index, next) =>
    setLoans((prev) => prev.map((l, i) => (i === index ? next : l)));

  const addLoan = () => setLoans((prev) => [...prev, { ...EMPTY_LOAN }]);

  const removeLoan = (index) => setLoans((prev) => prev.filter((_, i) => i !== index));

  if (loading) return <Layout><Spinner /></Layout>;
  if (!lar) return <Layout><Alert type="error">{error || 'Request not found'}</Alert></Layout>;

  return (
    <Layout title={`Loan Approval Request (${lar.ref_no})`} showDescription>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <div className="flex-between" style={{ marginBottom: 12 }}>
        <div className="flex gap-2" style={{ alignItems: 'center' }}>
          <strong>{lar.ref_no}</strong>
          <StatusPill status={lar.status} />
        </div>
        {readOnly && <span className="muted">Approved requests are read-only.</span>}
      </div>

      {/* Loan Details */}
      <Section title="Loan Details">
        <div className="form-grid form-grid--2">
          <div>
            <SelectField label="Relationship Status" listName="RelationshipStatus"
              value={lar.relationship_status} onChange={(v) => setField('relationship_status', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <SelectField label="Relationship Manager"
              options={managerOptions}
              hint={managers.length === 0
                ? 'No users hold the Relationship Manager role yet — add one in User Management.'
                : undefined}
              value={lar.relationship_manager_id} onChange={(v) => setField('relationship_manager_id', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <TextField label="Prepared By" value={lar.prepared_by}
              onChange={(v) => setField('prepared_by', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <TextField label="Sponsor (If Applicable)" value={lar.sponsor}
              onChange={(v) => setField('sponsor', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <TextField label="Business Type / Occupation" value={lar.business_type_occupation}
              onChange={(v) => setField('business_type_occupation', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <TextField label="TCE Relationship Name" value={lar.tce_relationship_name}
              onChange={(v) => setField('tce_relationship_name', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <TextField label="TCE Relationship Code" value={lar.tce_relationship_code}
              onChange={(v) => setField('tce_relationship_code', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <YesNoField label="Serves as Annual Relationship Review?"
              value={lar.serves_as_annual_review ? 'Yes' : lar.serves_as_annual_review === false ? 'No' : ''}
              onChange={(v) => setField('serves_as_annual_review', v === 'Yes')} disabled={readOnly} />
          </div>

          <div>
            <SelectField label="Originating Bank" listName="OriginatingBank"
              value={lar.originating_bank} onChange={(v) => setField('originating_bank', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <SelectField label="LOB Branch" listName="LOBBranch"
              value={lar.lob_branch} onChange={(v) => setField('lob_branch', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <CurrencyField label={`ACH Exposure (${config.currency_symbol})(Current)`}
              value={lar.ach_exposure_current} onChange={(v) => setField('ach_exposure_current', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <CurrencyField label={`ACH Exposure (${config.currency_symbol})(Proposed)`}
              value={lar.ach_exposure_proposed} onChange={(v) => setField('ach_exposure_proposed', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <TextField label="Approved ACH Relationship Name" value={lar.approved_ach_relationship_name}
              onChange={(v) => setField('approved_ach_relationship_name', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <CurrencyField label={`Total Credit Exposure (${config.currency_symbol}) (Proposed)`}
              value={lar.total_credit_exposure_proposed} onChange={(v) => setField('total_credit_exposure_proposed', v)} disabled={readOnly} />
            <div style={{ height: 10 }} />
            <CurrencyField label={`Total Credit Exposure (${config.currency_symbol}) (Current)`}
              value={lar.total_credit_exposure_current} onChange={(v) => setField('total_credit_exposure_current', v)} disabled={readOnly} />
          </div>
        </div>
      </Section>

      <Section title="Borrower Information">
        <RepeatableTable columns={BORROWER_COLUMNS} rows={borrowers} onChange={setBorrowers}
          newRow={{ borrower_name: '' }} minRows={1} disabled={readOnly} />
      </Section>

      <Section title="Guarantor Information">
        <RepeatableTable columns={GUARANTOR_COLUMNS} rows={guarantors} onChange={setGuarantors}
          newRow={{ guarantor_name: '' }} minRows={1} disabled={readOnly} />
      </Section>

      {loans.map((loan, index) => (
        <LoanSummary
          key={loan.id || index}
          loan={loan}
          index={index}
          onChange={(next) => updateLoan(index, next)}
          onRemove={() => removeLoan(index)}
          canRemove={loans.length > 1}
          disabled={readOnly}
          currency={config.currency_symbol}
        />
      ))}

      {!readOnly && (
        <div className="btn-bar">
          <button type="button" className="btn btn--secondary" onClick={addLoan}>Add Loan</button>
        </div>
      )}

      <Section title="Other Loan Information">
        <div className="form-grid form-grid--2">
          <TextArea label="Additional Comments:" value={lar.additional_comments}
            onChange={(v) => setField('additional_comments', v)} disabled={readOnly} />
          <TextArea label="Environmental Concerns Noted:" value={lar.environmental_concerns}
            onChange={(v) => setField('environmental_concerns', v)} disabled={readOnly} />
        </div>
        <div style={{ height: 12 }} />
        <TextArea label="Condition to close:" rows={4} value={lar.conditions_to_close}
          onChange={(v) => setField('conditions_to_close', v)} disabled={readOnly} />
      </Section>

      <ApprovalPanel
        lar={lar}
        signatures={signatures}
        onSignaturesChange={setSignatures}
        onRefresh={load}
        disabled={readOnly}
      />

      <AttachmentPanel larId={id} disabled={readOnly} />

      <div className="btn-bar">
        <button type="button" className="btn btn--secondary"
          onClick={() => exportLarToPdf({ lar, borrowers, guarantors, loans, signatures, config })}>
          Download PDF
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => navigate('/dashboard')}>Dashboard</button>
        {!readOnly && (
          <button type="button" className="btn" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        )}
        <button type="button" className="btn" onClick={() => navigate(`/lar/${id}/amp`)}>Next</button>
      </div>
    </Layout>
  );
}
