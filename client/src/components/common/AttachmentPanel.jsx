import { useEffect, useState, useCallback } from 'react';
import Section from './Section';
import { Alert } from './Misc';
import { attachmentApi } from '../../services/api';
import { formatDisplayDate } from '../../utils/format';

export default function AttachmentPanel({ larId, disabled }) {
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    attachmentApi.list(larId).then(({ data }) => setFiles(data)).catch(() => {});
  }, [larId]);

  useEffect(() => { load(); }, [load]);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      await attachmentApi.upload(larId, file);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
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

  return (
    <Section title="Attachments" align="left">
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>

      {!disabled && (
        <label className="btn btn--secondary btn--sm" style={{ display: 'inline-block' }}>
          {busy ? 'Uploading…' : '📎 Attach file'}
          <input
            type="file"
            hidden
            onChange={upload}
            accept=".pdf,.xls,.xlsx,.doc,.docx"
            disabled={busy}
          />
        </label>
      )}
      <div className="field__hint" style={{ marginTop: 6 }}>PDF, Excel and Word files, up to 25 MB.</div>

      {files.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr><th>File</th><th>Uploaded By</th><th>Date</th><th /></tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.id}>
                  <td><button type="button" className="link-btn" onClick={() => download(f)}>{f.file_name}</button></td>
                  <td>{f.uploaded_by_name}</td>
                  <td>{formatDisplayDate(f.created_at)}</td>
                  <td className="data-table__actions">
                    {!disabled && (
                      <button type="button" className="btn btn--danger btn--sm" onClick={() => remove(f.id)}>
                        Delete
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
