import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';
import { initials } from '../lib/labels';
import { Logo } from './Logo';

export function Shell({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const link = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`;

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Основное меню">
        <Logo />
        <NavLink to="/app" end className={link}>Собеседования</NavLink>
        <NavLink to="/app/problems" className={link}>Банк задач</NavLink>
        <div className="spacer" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8 }}>
          <div className="avatar">{initials(user?.name)}</div>
          <div style={{ fontSize: 13, minWidth: 0 }}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.name}</div>
            <div className="muted">{user?.organizationName ?? 'Интервьюер'}</div>
          </div>
        </div>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => {
            logout();
            navigate('/login');
          }}
        >
          Выйти
        </button>
      </nav>
      <main className="shell-main">{children}</main>
      {aside}
    </div>
  );
}
