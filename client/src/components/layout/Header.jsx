import { useNavigate } from 'react-router-dom';
import { useConfig } from '../../context/ConfigContext';
import { useAuth } from '../../context/AuthContext';
import { formatDisplayDate } from '../../utils/format';

export default function Header({ title, subtitle, showDescription = false }) {
  const { config } = useConfig();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const signOut = () => {
    logout();
    // replace, so Back cannot return to the signed-in screen.
    navigate('/login', { replace: true });
  };

  const initials = user
    ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase()
    : '';
  const bankInitials = (config.bank_name || 'B')
    .split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();

  return (
    <>
      <header className="app-header">
        <div className="app-header__brand">
          <div className="app-header__logo">
            {config.logo_url
              ? <img src={config.logo_url} alt={config.bank_name} />
              : bankInitials}
          </div>
          <span className="app-header__bank">{config.bank_name}</span>
        </div>

        <div className="app-header__center">
          <div className="app-header__title">{title || config.app_name}</div>
          {(subtitle ?? config.app_subtitle) && (
            <div className="app-header__subtitle">{subtitle ?? config.app_subtitle}</div>
          )}
        </div>

        <div className="app-header__user">
          <div className="app-header__user-info">
            <div className="app-header__user-name">
              {user ? `${user.firstName} ${user.lastName}` : ''}
            </div>
            <div className="app-header__user-date">{formatDisplayDate(new Date())}</div>
          </div>
          <div className="app-header__avatar" title={user?.username}>{initials}</div>
          {user && (
            <button
              type="button"
              className="app-header__signout"
              onClick={signOut}
              title={`Sign out ${user.username}`}
            >
              Sign Out
            </button>
          )}
        </div>
      </header>

      {showDescription && config.description_text && (
        <div className="app-description">{config.description_text}</div>
      )}
    </>
  );
}
