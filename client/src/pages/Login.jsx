import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useConfig } from '../context/ConfigContext';
import { TextField } from '../components/common/Field';
import { Alert } from '../components/common/Misc';

export default function Login() {
  const { login } = useAuth();
  const { config } = useConfig();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const bankInitials = (config.bank_name || 'B')
    .split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="login-card__logo">
          {config.logo_url ? <img src={config.logo_url} alt={config.bank_name} /> : bankInitials}
        </div>
        <h1>{config.bank_name}</h1>
        <p className="login-card__sub">{config.app_name}</p>

        <Alert type="error">{error}</Alert>

        <TextField
          label="Username"
          value={username}
          onChange={setUsername}
          required
          autoComplete="username"
          autoFocus
          spellCheck={false}
          autoCapitalize="none"
        />
        <div style={{ height: 12 }} />
        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          required
          autoComplete="current-password"
        />

        <div style={{ height: 20 }} />
        <button type="submit" className="btn" style={{ width: '100%' }} disabled={busy}>
          {busy ? 'Signing in…' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
