import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import RepeatableTable from '../components/common/RepeatableTable';
import LoanSummary from '../components/lar/LoanSummary';
import ApprovalPanel from '../components/approval/ApprovalPanel';
import AttachmentPanel from '../components/common/AttachmentPanel';
import { SelectField, TextField, CurrencyField, YesNoField } from '../components/common/Field';
import { Spinner, Alert, StatusPill, Modal } from '../components/common/Misc';
import { larApi, userApi, workflowApi } from '../services/api';
import { useConfig } from '../context/ConfigContext';
import PdfExportModal from '../components/common/PdfExportModal';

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

// Fields that used to be held once per request and now belong to each loan.
const OTHER_INFO = ['additional_comments', 'environmental_concerns', 'conditions_to_close'];

// An untouched blank loan is not saved, so it does not produce an empty worksheet.
const hasContent = (loan) => Object.entries(loan).some(([, v]) =>
  (Array.isArray(v) ? v.length > 0 : v !== '' && v !== null && v !== undefined));

// How long to wait after the last keystroke before filing a brand-new request.
// Long enough that typing a word does not fire mid-word, short enough that the
// number appears while the user is still looking at the first field.
const DRAFT_DELAY_MS = 800;

// Everything on the page that counts as "the user has entered something",
// mirroring the server's own rule for issuing a reference number.
const formHasContent = (lar, borrowers, guarantors, loans) => {
  const typed = Object.entries(lar || {}).some(([k, v]) => {
    if (k === 'status') return false;            // set by us, not the user
    if (v === undefined || v === null) return false;
    if (typeof v === 'string') return v.trim() !== '';
    if (typeof v === 'boolean') return v;
    return true;
  });
  return typed
    || borrowers.some(b => b.borrower_name)
    || guarantors.some(g => g.guarantor_name)
    || loans.some(hasContent);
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

  const isNew = !id || id === 'new';
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [comments, setComments] = useState('');
  const [exporting, setExporting] = useState(false);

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
      const loaded = larRes.data.loans.length ? larRes.data.loans : [{ ...EMPTY_LOAN }];
      // Carry request-level text saved by the previous version onto the first loan.
      if (!loaded.some(l => OTHER_INFO.some(k => l[k]))) {
        loaded[0] = { ...loaded[0], ...Object.fromEntries(OTHER_INFO.map(k => [k, larRes.data[k] || ''])) };
      }
      setLoans(loaded);
      setSignatures(larRes.data.signatures);
      setManagers(mgrRes.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load the request');
    } finally {
      setLoading(false);
    }
  }, [id]);

  // Set while the draft is being filed, so two changes in quick succession
  // cannot create two records.
  const filing = useRef(false);
  // The id we have just created and already hold in state. Seeing it here
  // means there is nothing to read back, and reading it back would throw away
  // whatever has been typed since.
  const justFiled = useRef(null);

  useEffect(() => {
    if (!isNew) {
      if (justFiled.current === id) {
        justFiled.current = null;
        filing.current = false;
        setLoading(false);
        return;
      }
      load();
      return;
    }
    setLar({ status: 'Draft' });
    setBorrowers([{ borrower_name: '' }]);
    setGuarantors([{ guarantor_name: '' }]);
    setLoans([{ ...EMPTY_LOAN }]);
    setSignatures([]);
    userApi.getRelationshipManagers()
      .then(({ data }) => setManagers(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isNew, id, load]);

  /*
   * File the request as soon as anything is entered, rather than waiting for
   * Save. The number appears while the user is still filling the first field,
   * and an abandoned blank page costs nothing because an empty form never
   * reaches this point.
   *
   * What was typed stays on screen: the created record is merged into state
   * and the reload is skipped, so keystrokes during the request are not lost.
   */
  useEffect(() => {
    if (!isNew || loading || filing.current) return;
    if (!formHasContent(lar, borrowers, guarantors, loans)) return;

    const timer = setTimeout(async () => {
      if (filing.current) return;
      filing.current = true;
      try {
        const { data } = await larApi.create({
          ...lar,
          borrowers: borrowers.filter(b => b.borrower_name),
          guarantors: guarantors.filter(g => g.guarantor_name),
          loans: loans.filter(hasContent),
        });
        justFiled.current = data.id;
        setLar(prev => ({ ...prev, id: data.id, ref_no: data.ref_no, status: data.status }));
        setSignatures(data.signatures || []);
        setSuccess(`Draft ${data.ref_no} created. Keep going, then Save.`);
        navigate(`/lar/${data.id}`, { replace: true });
      } catch (err) {
        filing.current = false;
        setError(err.response?.data?.error || 'Unable to start the request');
      }
    }, DRAFT_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isNew, loading, lar, borrowers, guarantors, loans, navigate]);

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

  const persist = async (larId) => {
    // The request-level copies are cleared: the text is now saved with each loan.
    await larApi.update(larId, { ...lar, additional_comments: '', environmental_concerns: '', conditions_to_close: '' });
    await larApi.saveBorrowers(larId, borrowers.filter(b => b.borrower_name));
    await larApi.saveGuarantors(larId, guarantors.filter(g => g.guarantor_name));
    await larApi.saveLoans(larId, loans.filter(hasContent));
  };

  const save = async () => {
    setError('');
    setSuccess('');
    // Whether there is enough to create a record is the server's rule, so it is
    // not repeated here: an empty form comes back as a 400 and that message is
    // shown like any other save error.
    setSaving(true);
    let createdId = null;
    try {
      // The rows go with the create so the server can see that a borrower,
      // guarantor or loan on its own is enough to earn a reference number.
      // They are written by persist() below; create only counts them.
      if (isNew) {
        createdId = (await larApi.create({
          ...lar,
          borrowers: borrowers.filter(b => b.borrower_name),
          guarantors: guarantors.filter(g => g.guarantor_name),
          loans: loans.filter(hasContent),
        })).data.id;
      }
      const larId = createdId || id;
      await persist(larId);
      if (!createdId) {
        await larApi.saveSignatures(larId, signatures);
        await load();
      }
      setSuccess('Saved.');
      return true;
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save');
      return false;
    } finally {
      setSaving(false);
      // Move to the real record even if a later step failed, so that saving
      // again updates it instead of creating a second one.
      if (createdId) navigate(`/lar/${createdId}`, { replace: true });
    }
  };

  const submit = async () => {
    setConfirmSubmit(false);
    if (!(await save())) return;
    try {
      await workflowApi.submit(id, comments);
      setComments('');
      await load();
      setSuccess('Submitted for approval.');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to submit');
    }
  };

  const updateLoan = (index, next) =>
    setLoans((prev) => prev.map((l, i) => (i === index ? next : l)));

  const addLoan = () => setLoans((prev) => [...prev, { ...EMPTY_LOAN }]);

  const removeLoan = (index) => setLoans((prev) => prev.filter((_, i) => i !== index));

  if (loading) return <Layout><Spinner /></Layout>;
  if (!lar) return <Layout><Alert type="error">{error || 'Request not found'}</Alert></Layout>;

  const canSubmit = !isNew && (lar.status === 'Draft' || lar.status === 'Returned');

  return (
    <Layout title={lar.ref_no ? `Loan Approval Request (${lar.ref_no})` : 'New Loan Approval Request'} showDescription>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <div className="flex-between" style={{ marginBottom: 12 }}>
        <div className="flex gap-2" style={{ alignItems: 'center' }}>
          <strong>{lar.ref_no || 'The LAR number is assigned as soon as you enter something.'}</strong>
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
          onAdd={addLoan}
          onRemove={() => removeLoan(index)}
          canRemove={loans.length > 1}
          disabled={readOnly}
          currency={config.currency_symbol}
        />
      ))}

      {/* Always on the page, a new request included. Each panel needs a saved
          record to act on, so it shows its own fields and says what is waiting
          rather than vanishing. */}
      <ApprovalPanel
        lar={lar}
        signatures={signatures}
        onSignaturesChange={setSignatures}
        onRefresh={load}
        disabled={readOnly}
      />
      <AttachmentPanel larId={id} disabled={readOnly} />

      <div className="btn-bar">
        {/* Shown from the start, disabled until there is a record to act on,
            so the button bar does not change shape on the first save. */}
        <button type="button" className="btn btn--secondary" disabled={isNew}
          title={isNew ? 'Enter something first — the request is filed automatically' : undefined}
          onClick={() => setExporting(true)}>
          Download PDF
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => navigate('/dashboard')}>Dashboard</button>
        {!readOnly && (
          <button type="button" className="btn" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        )}
        {canSubmit && (
          <button type="button" className="btn btn--success" onClick={() => setConfirmSubmit(true)} disabled={saving}>
            Submit
          </button>
        )}
        <button type="button" className="btn" disabled={isNew}
          title={isNew ? 'Enter something first — the request is filed automatically' : undefined}
          onClick={() => navigate(`/lar/${id}/amp`)}>Next</button>
      </div>

      {confirmSubmit && (
        <Modal
          title="Submit for Approval"
          onClose={() => setConfirmSubmit(false)}
          footer={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirmSubmit(false)}>Cancel</button>
              <button type="button" className="btn" onClick={submit}>Save and Submit</button>
            </>
          }
        >
          <TextField label="Comments (optional)" value={comments} onChange={setComments} />
        </Modal>
      )}

      {exporting && (
        <PdfExportModal
          larId={id}
          current="lar"
          live={{ lar: { ...lar, borrowers, guarantors, loans: loans.filter(hasContent), signatures } }}
          onClose={() => setExporting(false)}
        />
      )}
    </Layout>
  );
}
