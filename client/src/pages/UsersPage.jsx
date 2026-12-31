import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import Section from '../components/common/Section';
import { Spinner, Alert, Modal } from '../components/common/Misc';
import { TextField, SelectField } from '../components/common/Field';
import { authApi, userApi } from '../services/api';
import { formatDisplayDate } from '../utils/format';

const EMPTY = {
  firstName: '', lastName: '', username: '', email: '', phone: '', password: '', roleId: '',
};

/** Mirrors the server's rules so the admin sees failures before submitting.
 *  The server re-checks every one of these — this is a convenience, not the gate. */
function passwordChecklist(password, { username, firstName, lastName }, minLength) {
  const contains = (part) => {
    const needle = String(part ?? '').trim().toLowerCase();
    return needle.length >= 3 && password.toLowerCase().includes(needle);
  };
  return [
    { label: `At least ${minLength} characters`, ok: password.length >= minLength },
    { label: 'An uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'A lowercase letter', ok: /[a-z]/.test(password) },
    { label: 'A number', ok: /[0-9]/.test(password) },
    { label: 'A symbol', ok: /[^A-Za-z0-9]/.test(password) },
    {
      label: 'Does not contain the name or username',
      ok: !contains(username) && !contains(firstName) && !contains(lastName),
    },
  ];
}

function PasswordChecklist({ password, identity, minLength }) {
  if (!password) return null;
  const items = passwordChecklist(password, identity, minLength);
  return (
    <ul className="password-rules">
      {items.map(item => (
        <li key={item.label} className={item.ok ? 'is-met' : undefined}>
          <span aria-hidden="true">{item.ok ? '✓' : '○'}</span> {item.label}
        </li>
      ))}
    </ul>
  );
}

export default function UsersPage() {
  const navigate = useNavigate();

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [policy, setPolicy] = useState('');

  // The minimum is a server setting; read it rather than hard-coding a number
  // that could drift out of step with PASSWORD_MIN_LENGTH.
  const minLength = Number(policy.match(/At least (\d+) characters/)?.[1]) || 12;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes, policyRes] = await Promise.all([
        userApi.getAll(), userApi.getRoles(), authApi.passwordPolicy(),
      ]);
      setUsers(usersRes.data);
      setRoles(rolesRes.data);
      setPolicy(policyRes.data.rules);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const create = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await userApi.create(form);
      setForm(EMPTY);
      setSuccess('User created.');
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to create the user');
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = {
        firstName: editing.first_name,
        lastName: editing.last_name,
        username: editing.username,
        email: editing.email,
        phone: editing.phone,
        roleId: editing.role_id,
        isActive: editing.is_active,
      };
      if (editing.newPassword) payload.password = editing.newPassword;

      await userApi.update(editing.id, payload);
      setEditing(null);
      setSuccess('User updated.');
      await load();
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to update the user');
    } finally {
      setSaving(false);
    }
  };

  // Only these two roles can be given to a user. A user who already holds
  // another role keeps it in the Edit dropdown so their row still shows it.
  const ASSIGNABLE_ROLES = ['Admin', 'Relationship Manager'];
  const roleOptions = roles
    .filter(r => ASSIGNABLE_ROLES.includes(r.name))
    .map(r => ({ value: r.id, label: r.name }));
  const editRoleOptions = roles
    .filter(r => ASSIGNABLE_ROLES.includes(r.name) || r.id === editing?.role_id)
    .map(r => ({ value: r.id, label: r.name }));

  return (
    <Layout title="User Management">
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>{success}</Alert>

      <Section title="Add User" align="left">
        <div className="form-grid form-grid--2">
          <TextField label="First Name" value={form.firstName} onChange={(v) => set('firstName', v)}
            required placeholder="Enter text" />
          <TextField label="Last Name" value={form.lastName} onChange={(v) => set('lastName', v)}
            required placeholder="Enter text" />
          <TextField label="Username" value={form.username}
            onChange={(v) => set('username', v.toLowerCase())}
            required placeholder="e.g. j.smith" autoComplete="off"
            spellCheck={false} autoCapitalize="none"
            hint="What this person signs in with. Letters, numbers, dot, underscore, hyphen." />
          <TextField label="Email" type="email" value={form.email} onChange={(v) => set('email', v)}
            placeholder="Enter text" hint="Optional — for contact, not sign-in." />
          <TextField label="Phone" value={form.phone} onChange={(v) => set('phone', v)}
            placeholder="Enter text" />
          <SelectField label="Role" options={roleOptions} value={form.roleId}
            onChange={(v) => set('roleId', v)} required />
          <div>
            <TextField label="Password" type="password" value={form.password}
              onChange={(v) => set('password', v)} required autoComplete="new-password"
              hint={form.password ? undefined : policy} />
            <PasswordChecklist password={form.password} identity={form} minLength={minLength} />
          </div>
        </div>
        <div className="btn-bar">
          <button type="button" className="btn btn--ghost" onClick={() => setForm(EMPTY)}>Clear</button>
          <button type="button" className="btn" onClick={create} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </Section>

      {loading ? <Spinner /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>First Name</th><th>Last Name</th><th>Username</th><th>Email</th>
                <th>Phone</th><th>Role</th><th>Active</th><th>Last Login</th><th />
              </tr>
            </thead>
            <tbody>
              {users.length === 0 && (
                <tr><td colSpan={9} className="text-center muted" style={{ padding: 28 }}>No users yet.</td></tr>
              )}
              {users.map(u => (
                <tr key={u.id}>
                  <td>{u.first_name}</td>
                  <td>{u.last_name}</td>
                  <td><code>{u.username}</code></td>
                  <td>{u.email || '—'}</td>
                  <td>{u.phone}</td>
                  <td>{u.role_name}</td>
                  <td>{u.is_active ? 'Yes' : 'No'}</td>
                  <td>{u.last_login ? formatDisplayDate(u.last_login) : '—'}</td>
                  <td className="data-table__actions">
                    <button type="button" className="btn btn--sm"
                      onClick={() => setEditing({ ...u, newPassword: '' })}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="btn-bar">
        <button type="button" className="btn btn--ghost" onClick={() => navigate('/dashboard')}>Dashboard</button>
      </div>

      {editing && (
        <Modal
          title={`Edit ${editing.first_name} ${editing.last_name}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="btn" onClick={saveEdit} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          }
        >
          <div className="form-grid">
            <TextField label="First Name" value={editing.first_name}
              onChange={(v) => setEditing(p => ({ ...p, first_name: v }))} />
            <TextField label="Last Name" value={editing.last_name}
              onChange={(v) => setEditing(p => ({ ...p, last_name: v }))} />
            <TextField label="Username" value={editing.username}
              onChange={(v) => setEditing(p => ({ ...p, username: v.toLowerCase() }))}
              spellCheck={false} autoCapitalize="none" />
            <TextField label="Email" type="email" value={editing.email || ''}
              onChange={(v) => setEditing(p => ({ ...p, email: v }))} />
            <TextField label="Phone" value={editing.phone || ''}
              onChange={(v) => setEditing(p => ({ ...p, phone: v }))} />
            <SelectField label="Role" options={editRoleOptions} value={editing.role_id}
              onChange={(v) => setEditing(p => ({ ...p, role_id: v }))} />
            <SelectField label="Active" options={['Yes', 'No']}
              value={editing.is_active ? 'Yes' : 'No'}
              onChange={(v) => setEditing(p => ({ ...p, is_active: v === 'Yes' }))} />
            <div>
              <TextField label="Reset Password" type="password" value={editing.newPassword}
                onChange={(v) => setEditing(p => ({ ...p, newPassword: v }))}
                hint="Leave blank to keep the current password." autoComplete="new-password" />
              <PasswordChecklist
                password={editing.newPassword}
                identity={{
                  username: editing.username,
                  firstName: editing.first_name,
                  lastName: editing.last_name,
                }}
                minLength={minLength}
              />
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  );
}
