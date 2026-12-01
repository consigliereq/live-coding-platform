import { Link } from 'react-router';

export function Logo({ to = '/app', size = 22 }: { to?: string; size?: number }) {
  return (
    <Link to={to} className="logo">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#4f8cff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="8 6 2 12 8 18" />
        <polyline points="16 6 22 12 16 18" />
      </svg>
      LiveCode
    </Link>
  );
}
