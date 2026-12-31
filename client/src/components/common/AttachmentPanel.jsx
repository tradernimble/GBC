import { useEffect, useState, useCallback } from 'react';
import Section from './Section';
import { Alert, EmptyState } from './Misc';
import { attachmentApi } from '../../services/api';
import { formatDisplayDate } from '../../utils/format';

const ACCEPT = '.pdf,.xls,.xlsx,.doc,.docx';
const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Files on a request. A chosen file is held here and sent when the request is
 * saved as a draft or submitted, like every other field on the page, so a file
 * can be attached before the request exists.
 */
export default function AttachmentPanel({ larId, disabled, pending = [], onPendingChange }) {
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    if (!larId) { setFiles([]); return; }
    attachmentApi.list(larId).then(({ data }) => setFiles(data)).catch(() => {});
  }, [larId]);

  useEffect(() => { load(); }, [load]);

  const choose = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');

    // The server checks these when the file is finally sent, which may be a
    // while from now, so they are checked on choosing it as well.
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!ACCEPT.split(',').includes(ext)) {
      setError('Only PDF, Excel and Word files can be attached.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('That file is larger than 25 MB.');
      return;
    }

    onPendingChange?.([...pending, file]);
  };

  // Downloads need the sign-in token, which a plain link would not send.
  const download = async (file) => {
    try {
      const { data } = await attachmentApi.download(file.id);
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.file_name;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to download the attachment');
    }
  };

  const remove = async (id) => {
    try {
      await attachmentApi.remove(id);
      load();
    } catch {
      setError('Unable to delete attachment');
    }
  };

  const rows = [
    ...files.map((f) => ({ ...f, queued: false })),
    ...pending.map((f, index) => ({ id: `queued-${index}`, file_name: f.name, queued: true, index })),
  ];

  return (
    <Section title="Attachments" align="left">
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>

      {!disabled && (
        <label className="btn btn--secondary btn--sm" style={{ display: 'inline-block' }}>
          📎 Attach file
          <input type="file" hidden onChange={choose} accept={ACCEPT} />
        </label>
      )}
      <div className="field__hint" style={{ marginTop: 6 }}>
        PDF, Excel and Word files, up to 25 MB. Sent when you save the draft or submit.
      </div>

      {rows.length === 0 ? (
        <EmptyState>No files attached yet.</EmptyState>
      ) : (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr><th>File</th><th>Uploaded By</th><th>Date</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id}>
                  <td>
                    {f.queued
                      ? f.file_name
                      : <button type="button" className="link-btn" onClick={() => download(f)}>{f.file_name}</button>}
                  </td>
                  <td>{f.queued ? <span className="muted">Not saved yet</span> : f.uploaded_by_name}</td>
                  <td>{f.queued ? '' : formatDisplayDate(f.created_at)}</td>
                  <td className="data-table__actions">
                    {!disabled && (
                      <button
                        type="button"
                        className="btn btn--danger btn--sm"
                        onClick={() => (f.queued ? onPendingChange?.(pending.filter((_, i) => i !== f.index)) : remove(f.id))}
                      >
                        {f.queued ? 'Remove' : 'Delete'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
