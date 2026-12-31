import { NavLink, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function Sidebar() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const { hasRole } = useAuth();

  // The LAR sub-sections only make sense once a request exists.
  const larPath = (suffix) => (id ? `/lar/${id}${suffix}` : null);

  // A new request has no id yet, but Section 1 is the page being filled in, so
  // it stays a live link and lights up like any other section.
  const section1 = larPath('') || (pathname === '/lar/new' ? '/lar/new' : null);

  const subItems = [
    { label: 'LAR Sect1', icon: '⊕', to: section1 },
    { label: 'LAR Sect2:AMP', icon: '◉', to: larPath('/amp') },
    { label: 'LAR Sect3:RES', icon: '◉', to: larPath('/res') },
    { label: 'LAR Sect4:IAF', icon: '◉', to: larPath('/iaf') },
    { label: 'Loan Code Worksheet', icon: '◉', to: larPath('/lcw') },
  ];

  return (
    <nav className="sidebar">
      <div className="sidebar__grip">⠿</div>

      <NavLink to="/dashboard" className={({ isActive }) => `sidebar__item${isActive ? ' is-active' : ''}`}>
        <span className="sidebar__icon">⌂</span>
        <span>Dashboard</span>
      </NavLink>

      <NavLink to="/lar/new" className={({ isActive }) => `sidebar__item${isActive ? ' is-active' : ''}`}>
        <span className="sidebar__icon">+</span>
        <span>Loan Request</span>
      </NavLink>

      {subItems.map((item) => (
        item.to ? (
          <NavLink
            key={item.label}
            to={item.to}
            end={item.label === 'LAR Sect1'}
            className={({ isActive }) => `sidebar__item sidebar__item--sub${isActive ? ' is-active' : ''}`}
          >
            <span className="sidebar__icon">{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ) : (
          <span key={item.label} className="sidebar__item sidebar__item--sub" style={{ opacity: 0.55, cursor: 'default' }}>
            <span className="sidebar__icon">{item.icon}</span>
            <span>{item.label}</span>
          </span>
        )
      ))}

      {hasRole('Admin') && (
        <NavLink to="/settings" className={({ isActive }) => `sidebar__item${isActive ? ' is-active' : ''}`}>
          <span className="sidebar__icon">⚙</span>
          <span>Setting</span>
        </NavLink>
      )}

      {hasRole('Admin') && (
        <NavLink to="/users" className={({ isActive }) => `sidebar__item${isActive ? ' is-active' : ''}`}>
          <span className="sidebar__icon">○</span>
          <span>User</span>
        </NavLink>
      )}
    </nav>
  );
}
