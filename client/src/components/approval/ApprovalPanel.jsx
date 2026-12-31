import { useState, useEffect, useRef, Fragment } from 'react';
import Section from '../common/Section';
import { Modal, Alert } from '../common/Misc';
import { workflowApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

// The rows the server creates with every request. Used only to give the panel
// its shape before the request has been saved and the real rows exist.
const SIGNATURE_ROLES = [
  'Underwriter',
  'Relationship Manager',
  'Line Of Business Leader',
  'Senior Credit Officer',
  'Director of Enterprise Risk',
  'Chief Risk/Credit Officer',
  'Other Approval Authority',
];

// Which role may act at each stage, mirroring the server's workflow service.
const STAGE_APPROVERS = {
  'Submitted': ['Relationship Manager'],
  'Pending SCO': ['Senior Credit Officer'],
  'Pending Final': ['Director of Enterprise Risk', 'Chief Risk Officer'],
};

// The relationship manager is picked in Loan Details, so their line starts
// from that choice instead of being typed a second time. It is only a starting
// point: the name can still be corrected by hand.
const DERIVED_ROLE = 'Relationship Manager';

export default function ApprovalPanel({
  lar, signatures, onSignaturesChange, onRefresh, disabled,
  relationshipManagerId = '', relationshipManagerName = '',
}) {
  const { user } = useAuth();
  const [action, setAction] = useState(null);
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The server creates the seven approval rows with the request. Before that
  // first save they do not exist yet, so the same seven lines are stood up
  // here and can be filled in straight away; saving the draft carries whatever
  // was typed onto the real rows, matched by role.
  const rows = signatures.length
    ? signatures
    : SIGNATURE_ROLES.map((role_title, i) => ({
      id: `unsaved-${i}`, role_title, status: 'Pending',
    }));

  // The manager seen on the last run. undefined means this is the first, when
  // the record is simply being read and nobody has chosen anything.
  const lastManagerId = useRef(undefined);

  /*
   * Fill the relationship manager's line from the picker above: a blank line
   * takes the assigned manager's name, and choosing a different manager moves
   * the line to them.
   *
   * A name typed over the top is left alone. The line is only rewritten when
   * the picker itself changes, so this does not fight the keyboard — and the
   * manager list loads after the record, which is why the id is what is
   * watched rather than the name.
   */
  useEffect(() => {
    const managerChanged =
      lastManagerId.current !== undefined && lastManagerId.current !== relationshipManagerId;
    lastManagerId.current = relationshipManagerId;

    const row = rows.find(s => s.role_title === DERIVED_ROLE);
    if (!row) return;
    if (!managerChanged && (row.typed_name || '')) return;
    if ((row.typed_name || '') === (relationshipManagerName || '')) return;

    onSignaturesChange(rows.map(s => (
      s.role_title === DERIVED_ROLE ? { ...s, typed_name: relationshipManagerName } : s
    )));
  }, [relationshipManagerId, relationshipManagerName, rows, onSignaturesChange]);

  const canApprove = user?.role === 'Admin' ||
    (STAGE_APPROVERS[lar.status] || []).includes(user?.role);

  // Edits go through the displayed rows, so the first change to an unsaved
  // request lifts all seven lines into state rather than losing the keystroke.
  const updateSignature = (id, key, value) => {
    onSignaturesChange(rows.map(s => (s.id === id ? { ...s, [key]: value } : s)));
  };

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      if (action === 'approve') await workflowApi.approve(lar.id, comments);
      if (action === 'return') await workflowApi.returnRequest(lar.id, comments);
      setAction(null);
      setComments('');
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.error || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Section title="Loan Approval">
        <Alert type="error" onClose={() => setError('')}>{error}</Alert>

        <div className="approval-grid">
          {rows.map((s) => (
            <Fragment key={s.id}>
              <div className="approval-grid__label">{s.role_title}&rsquo;s Signature</div>
              <input
                aria-label={`${s.role_title} signature`}
                value={s.signature || ''}
                onChange={(e) => updateSignature(s.id, 'signature', e.target.value)}
                disabled={disabled}
              />
              <div className="approval-grid__date">Date</div>

              <div className="approval-grid__label">
                {s.role_title}&rsquo;s Typed Name
                {s.status !== 'Pending' && <span className="muted">&nbsp;({s.status})</span>}
              </div>
              <input
                aria-label={`${s.role_title} typed name`}
                value={s.typed_name || ''}
                onChange={(e) => updateSignature(s.id, 'typed_name', e.target.value)}
                disabled={disabled}
                title={s.role_title === DERIVED_ROLE
                  ? 'Starts from the Relationship Manager chosen in Loan Details; you can change it'
                  : undefined}
              />
              <input
                type="date"
                aria-label={`${s.role_title} date`}
                value={s.signature_date ? String(s.signature_date).slice(0, 10) : ''}
                onChange={(e) => updateSignature(s.id, 'signature_date', e.target.value || null)}
                disabled={disabled}
              />
            </Fragment>
          ))}
        </div>

        <div className="btn-bar">
          {canApprove && STAGE_APPROVERS[lar.status] && (
            <>
              <button type="button" className="btn btn--danger" onClick={() => setAction('return')}>
                Return for Changes
              </button>
              <button type="button" className="btn btn--success" onClick={() => setAction('approve')}>
                Approve
              </button>
            </>
          )}
        </div>
      </Section>

      {action && (
        <Modal
          title={action === 'approve' ? 'Approve Request' : 'Return for Changes'}
          onClose={() => { setAction(null); setComments(''); }}
          footer={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => { setAction(null); setComments(''); }}>
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${action === 'return' ? 'btn--danger' : ''}`}
                onClick={run}
                disabled={busy || (action === 'return' && !comments.trim())}
              >
                {busy ? 'Working…' : 'Confirm'}
              </button>
            </>
          }
        >
          <p className="muted" style={{ marginTop: 0 }}>
            {action === 'return'
              ? 'Comments are required and will be sent to the request owner.'
              : 'Add optional comments for the approval record.'}
          </p>
          <textarea
            rows={4}
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            style={{ width: '100%', padding: 8, border: '1px solid var(--field-border)', borderRadius: 4 }}
            placeholder="Comments"
          />
        </Modal>
      )}
    </>
  );
}
