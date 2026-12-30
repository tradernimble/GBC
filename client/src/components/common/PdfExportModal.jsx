import { useState } from 'react';
import { Modal, Alert } from './Misc';
import { exportLarPackage, PDF_TABS } from '../../utils/pdf';
import { useConfig } from '../../context/ConfigContext';

/** Asks which tabs to put in the PDF, then builds it. */
export default function PdfExportModal({ larId, current, live, onClose }) {
  const { config } = useConfig();
  const [tabs, setTabs] = useState([current]);
  const [includeAttachments, setIncludeAttachments] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = (key) =>
    setTabs((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      await exportLarPackage({ larId, tabs, includeAttachments, live, config });
      onClose();
    } catch (err) {
      console.error(err);
      setError('Unable to generate the PDF');
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Download PDF"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn" onClick={download}
            disabled={busy || (!tabs.length && !includeAttachments)}>
            {busy ? 'Generating…' : 'Download'}
          </button>
        </>
      }
    >
      <Alert type="error">{error}</Alert>
      <div className="check-list">
        <strong>Which tabs do you want in the PDF?</strong>
        <label>
          <input type="checkbox" checked={tabs.length === PDF_TABS.length}
            onChange={(e) => setTabs(e.target.checked ? PDF_TABS.map((t) => t.key) : [])} />
          All tabs
        </label>
        {PDF_TABS.map((t) => (
          <label key={t.key}>
            <input type="checkbox" checked={tabs.includes(t.key)} onChange={() => toggle(t.key)} />
            {t.label}
          </label>
        ))}
        <hr style={{ width: '100%' }} />
        <label>
          <input type="checkbox" checked={includeAttachments}
            onChange={(e) => setIncludeAttachments(e.target.checked)} />
          Include uploaded attachments
        </label>
      </div>
    </Modal>
  );
}
