import { useState, useEffect, Fragment } from 'react';
import Section from '../common/Section';
import { Modal, Alert, EmptyState } from '../common/Misc';
import { workflowApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { formatDisplayDate } from '../../utils/format';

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

export default function ApprovalPanel({ lar, signatures, onSignaturesChange, onRefresh, disabled }) {
  const { user } = useAuth();
  const [history, setHistory] = useState([]);
  const [action, setAction] = useState(null);
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // An unsaved request has no id, so there is no history to fetch.
  const saved = Boolean(lar.id);

  useEffect(() => {
    if (!saved) { setHistory([]); return; }
    workflowApi.getHistory(lar.id).then(({ data }) => setHistory(data)).catch(() => {});
  }, [saved, lar.id, lar.status]);

  // Before the first save the real rows do not exist. Show the same seven
  // roles, inert, so the section keeps its shape instead of standing empty.
  const rows = signatures.length
    ? signatures
    : SIGNATURE_ROLES.map((role_title, i) => ({
      id: `placeholder-${i}`, role_title, status: 'Pending', placeholder: true,
    }));

  const canApprove = user?.role === 'Admin' ||
    (STAGE_APPROVERS[lar.status] || []).includes(user?.role);

  const updateSignature = (id, key, value) => {
    onSignaturesChange(signatures.map(s => (s.id === id ? { ...s, [key]: value } : s)));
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

        {!saved && (
          <p className="muted" style={{ marginTop: 0 }}>
            Signing opens once the request is filed. Approval routing starts when it is submitted.
          </p>
        )}

        <div className="approval-grid">
          {rows.map((s) => (
            <Fragment key={s.id}>
              <div className="approval-grid__label">{s.role_title}&rsquo;s Signature</div>
              <input
                className="signature"
                aria-label={`${s.role_title} signature`}
                value={s.signature || ''}
                onChange={(e) => updateSignature(s.id, 'signature', e.target.value)}
                disabled={disabled || s.placeholder}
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
                disabled={disabled || s.placeholder}
              />
              <input
                type="date"
                aria-label={`${s.role_title} date`}
                value={s.signature_date ? String(s.signature_date).slice(0, 10) : ''}
                onChange={(e) => updateSignature(s.id, 'signature_date', e.target.value || null)}
                disabled={disabled || s.placeholder}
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

      <Section title="Approval History" align="left">
        {history.length === 0 ? (
          <EmptyState>
            Nothing yet. Submitting the request, and each approval or return after
            that, is recorded here.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th><th>Action</th><th>By</th><th>Role</th>
                  <th>From</th><th>To</th><th>Comments</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td>{formatDisplayDate(h.created_at)}</td>
                    <td>{h.action}</td>
                    <td>{h.approver_name}</td>
                    <td>{h.approver_role}</td>
                    <td>{h.from_status}</td>
                    <td>{h.to_status}</td>
                    <td>{h.comments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
