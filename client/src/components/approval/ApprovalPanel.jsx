import { useState, useEffect } from 'react';
import Section from '../common/Section';
import { Modal, Alert } from '../common/Misc';
import { workflowApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { formatDisplayDate } from '../../utils/format';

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

  useEffect(() => {
    workflowApi.getHistory(lar.id).then(({ data }) => setHistory(data)).catch(() => {});
  }, [lar.id, lar.status]);

  const canApprove = user?.role === 'Admin' ||
    (STAGE_APPROVERS[lar.status] || []).includes(user?.role);
  const canSubmit = lar.status === 'Draft' || lar.status === 'Returned';

  const updateSignature = (id, key, value) => {
    onSignaturesChange(signatures.map(s => (s.id === id ? { ...s, [key]: value } : s)));
  };

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      if (action === 'submit') await workflowApi.submit(lar.id, comments);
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

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '28%' }}>Approval Role</th>
                <th>Typed Name</th>
                <th style={{ width: 170 }}>Date</th>
                <th style={{ width: 110 }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {signatures.map((s) => (
                <tr key={s.id}>
                  <td>{s.role_title}</td>
                  <td>
                    <input
                      value={s.typed_name || ''}
                      onChange={(e) => updateSignature(s.id, 'typed_name', e.target.value)}
                      disabled={disabled}
                    />
                  </td>
                  <td>
                    <input
                      type="date"
                      value={s.signature_date ? String(s.signature_date).slice(0, 10) : ''}
                      onChange={(e) => updateSignature(s.id, 'signature_date', e.target.value || null)}
                      disabled={disabled}
                    />
                  </td>
                  <td>{s.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="btn-bar">
          {canSubmit && (
            <button type="button" className="btn" onClick={() => setAction('submit')}>
              Submit for Approval
            </button>
          )}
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

      {history.length > 0 && (
        <Section title="Approval History" align="left">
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
        </Section>
      )}

      {action && (
        <Modal
          title={action === 'submit' ? 'Submit for Approval'
            : action === 'approve' ? 'Approve Request' : 'Return for Changes'}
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
