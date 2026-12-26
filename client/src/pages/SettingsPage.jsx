import { useEffect, useState, useCallback } from 'react';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import { Spinner, Alert, Modal } from '../components/common/Misc';
import { TextField, SelectField, Field } from '../components/common/Field';
import { useConfig } from '../context/ConfigContext';
import { useDropdowns } from '../context/DropdownContext';
import { dropdownApi } from '../services/api';

// The branding fields a bank can set when the product is deployed for them.
const BRAND_FIELDS = [
  { key: 'bank_name', label: 'Bank Name', type: 'text' },
  { key: 'app_name', label: 'Application Title', type: 'text' },
  { key: 'app_subtitle', label: 'Application Subtitle', type: 'text' },
  { key: 'logo_url', label: 'Logo URL', type: 'text', hint: 'Public URL or path to the bank logo. Leave blank to show initials.' },
  { key: 'currency_symbol', label: 'Currency Symbol', type: 'text' },
  { key: 'currency_code', label: 'Currency Code', type: 'text' },
  { key: 'tce_threshold', label: 'TCE Threshold', type: 'text', hint: 'Exposure above which a LAR is required.' },
  { key: 'font_family', label: 'Font Family', type: 'text' },
];

const COLOR_FIELDS = [
  { key: 'primary_color', label: 'Primary Colour' },
  { key: 'secondary_color', label: 'Secondary Colour' },
  { key: 'accent_color', label: 'Accent Colour' },
  { key: 'header_bg_color', label: 'Header Background' },
  { key: 'header_text_color', label: 'Header Text' },
  { key: 'sidebar_bg_color', label: 'Sidebar Background' },
  { key: 'sidebar_text_color', label: 'Sidebar Text' },
  { key: 'sidebar_active_color', label: 'Sidebar Active Item' },
];

function BrandingTab() {
  const { config, updateConfig } = useConfig();
  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => { setDraft(config); }, [config]);

  const set = (key, value) => setDraft(prev => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {};
      for (const f of [...BRAND_FIELDS, ...COLOR_FIELDS]) payload[f.key] = draft[f.key] ?? '';
      payload.description_text = draft.description_text ?? '';
      await updateConfig(payload);
      setSuccess('Settings saved. The theme has been applied.');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <Section title="Identity" align="left">
        <div className="form-grid form-grid--2">
          {BRAND_FIELDS.map(f => (
            <TextField
              key={f.key}
              label={f.label}
              hint={f.hint}
              value={draft[f.key] ?? ''}
              onChange={(v) => set(f.key, v)}
            />
          ))}
        </div>
        <div style={{ height: 12 }} />
        <Field label="Description Banner" hint="Shown under the header on the dashboard and request form.">
          <textarea
            rows={3}
            value={draft.description_text ?? ''}
            onChange={(e) => set('description_text', e.target.value)}
          />
        </Field>
      </Section>

      <Section title="Theme Colours" align="left">
        <div className="form-grid form-grid--3">
          {COLOR_FIELDS.map(f => (
            <Field key={f.key} label={f.label}>
              <div className="color-input">
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(draft[f.key] || '') ? draft[f.key] : '#1565C0'}
                  onChange={(e) => set(f.key, e.target.value)}
                />
                <input
                  type="text"
                  value={draft[f.key] ?? ''}
                  onChange={(e) => set(f.key, e.target.value)}
                />
              </div>
            </Field>
          ))}
        </div>

        <div style={{ marginTop: 16 }}>
          <div className="field__label" style={{ marginBottom: 6 }}>Preview</div>
          <div style={{
            background: draft.header_bg_color, color: draft.header_text_color,
            padding: 14, borderRadius: 4, display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <div style={{
              width: 42, height: 42, borderRadius: '50%', background: '#FFF',
              color: draft.primary_color, display: 'grid', placeItems: 'center', fontWeight: 700,
            }}>
              {(draft.bank_name || 'B').split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase()}
            </div>
            <strong>{draft.bank_name}</strong>
            <span style={{ marginLeft: 'auto' }}>{draft.app_name}</span>
          </div>
        </div>
      </Section>

      <div className="btn-bar">
        <button type="button" className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </div>
    </>
  );
}

function DropdownTab() {
  const { reload } = useDropdowns();
  const [listNames, setListNames] = useState([]);
  const [selectedList, setSelectedList] = useState('');
  const [rows, setRows] = useState([]);
  const [newValue, setNewValue] = useState('');
  const [newListName, setNewListName] = useState('');
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadNames = useCallback(async () => {
    const { data } = await dropdownApi.getListNames();
    setListNames(data);
    setSelectedList(prev => prev || data[0] || '');
    setLoading(false);
  }, []);

  const loadRows = useCallback(async () => {
    if (!selectedList) { setRows([]); return; }
    const { data } = await dropdownApi.getList(selectedList);
    setRows(data);
  }, [selectedList]);

  useEffect(() => { loadNames(); }, [loadNames]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const addValue = async () => {
    const listName = newListName.trim() || selectedList;
    if (!listName || !newValue.trim()) {
      setError('Choose a list and enter a value');
      return;
    }
    try {
      await dropdownApi.create({ listName, value: newValue.trim(), displayOrder: rows.length });
      setNewValue('');
      setNewListName('');
      setSuccess('Value added.');
      setError('');
      await loadNames();
      if (listName === selectedList) await loadRows(); else setSelectedList(listName);
      reload();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to add the value');
    }
  };

  const toggleActive = async (row) => {
    try {
      await dropdownApi.update(row.id, { isActive: !row.is_active });
      await loadRows();
      reload();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to update');
    }
  };

  const saveEdit = async () => {
    try {
      await dropdownApi.update(editing.id, { value: editing.value });
      setEditing(null);
      setSuccess('Value updated.');
      await loadRows();
      reload();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to update');
    }
  };

  const remove = async (row) => {
    try {
      await dropdownApi.remove(row.id);
      setSuccess('Value deleted.');
      await loadRows();
      reload();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to delete');
    }
  };

  if (loading) return <Spinner />;

  return (
    <>
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <Section title="Dropdown Master" align="left">
        <div className="form-grid form-grid--3" style={{ alignItems: 'end' }}>
          <SelectField
            label="List Name"
            options={listNames}
            value={selectedList}
            onChange={setSelectedList}
            placeholder="Select a list…"
          />
          <TextField
            label="New Value"
            value={newValue}
            onChange={setNewValue}
            placeholder="Enter text"
          />
          <TextField
            label="Or create a new list"
            value={newListName}
            onChange={setNewListName}
            placeholder="New list name (optional)"
          />
        </div>
        <div className="btn-bar">
          <button type="button" className="btn" onClick={addValue}>Add Value</button>
        </div>
      </Section>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: 70 }}>Id</th>
              <th>Name</th>
              <th style={{ width: 90 }}>Active</th>
              <th style={{ width: 160 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={4} className="text-center muted" style={{ padding: 28 }}>
                No values in this list yet.
              </td></tr>
            )}
            {rows.map(row => (
              <tr key={row.id}>
                <td>{row.id}</td>
                <td>{row.value}</td>
                <td>{row.is_active ? 'Yes' : 'No'}</td>
                <td className="data-table__actions">
                  <button type="button" className="btn btn--sm" onClick={() => setEditing({ ...row })}>Edit</button>
                  {' '}
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => toggleActive(row)}>
                    {row.is_active ? 'Disable' : 'Enable'}
                  </button>
                  {' '}
                  <button type="button" className="btn btn--danger btn--sm" onClick={() => remove(row)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <Modal
          title="Edit Value"
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="btn" onClick={saveEdit}>Save</button>
            </>
          }
        >
          <TextField
            label="Value"
            value={editing.value}
            onChange={(v) => setEditing(prev => ({ ...prev, value: v }))}
          />
        </Modal>
      )}
    </>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState('branding');

  return (
    <Layout title="Settings">
      <div className="tabs">
        <button type="button" className={`tab${tab === 'branding' ? ' is-active' : ''}`}
          onClick={() => setTab('branding')}>Branding &amp; Theme</button>
        <button type="button" className={`tab${tab === 'dropdowns' ? ' is-active' : ''}`}
          onClick={() => setTab('dropdowns')}>Dropdown Master</button>
      </div>

      {tab === 'branding' ? <BrandingTab /> : <DropdownTab />}
    </Layout>
  );
}
