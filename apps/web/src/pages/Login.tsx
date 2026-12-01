import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Logo } from '../components/Logo';
import { errorText } from '../lib/api';
import { useAuth } from '../lib/auth';

export function Login() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [org, setOrg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(email, password);
      else await register({ email, password, name, organizationName: org || undefined });
      navigate((location.state as { from?: string } | null)?.from ?? '/app', { replace: true });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100%', display: 'flex', flexWrap: 'wrap' }}>
      <section style={{ flex: '1 1 480px', padding: 64, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 48, background: 'var(--panel)', borderRight: '1px solid var(--border)' }}>
        <Logo to="/login" size={28} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 520 }}>
          <h1 style={{ fontSize: 40, lineHeight: 1.15 }}>Технические собеседования в одном окне</h1>
          <p className="muted" style={{ margin: 0, fontSize: 16, lineHeight: 1.6 }}>
            Общий редактор кода, запуск в изолированной песочнице, видеосвязь и автоматическая проверка тестами — прямо в браузере.
          </p>
        </div>
        <div style={{ color: 'var(--faint)', fontSize: 13 }}>Учебный проект · 2026</div>
      </section>

      <section style={{ flex: '1 1 420px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px' }}>
        <form onSubmit={submit} style={{ width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <h2 style={{ fontSize: 24, marginBottom: 6 }}>{mode === 'login' ? 'Вход для интервьюеров' : 'Регистрация'}</h2>
            <p className="muted" style={{ margin: 0 }}>Кандидатам вход не нужен — откройте ссылку-приглашение.</p>
          </div>
          {mode === 'register' && (
            <>
              <label className="field">Имя
                <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="field">Команда или компания
                <input className="input" placeholder="Необязательно" value={org} onChange={(e) => setOrg(e.target.value)} />
              </label>
            </>
          )}
          <label className="field">Email
            <input className="input" type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field">Пароль
            <input className="input" type="password" required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <div className="error-box" role="alert">{error}</div>}
          <button className="btn btn-primary" disabled={busy} style={{ height: 44 }}>
            {busy ? 'Подождите…' : mode === 'login' ? 'Войти' : 'Создать аккаунт'}
          </button>
          <p className="muted" style={{ margin: 0, textAlign: 'center' }}>
            {mode === 'login' ? 'Нет аккаунта? ' : 'Уже есть аккаунт? '}
            <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--link)' }} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
              {mode === 'login' ? 'Зарегистрироваться' : 'Войти'}
            </button>
          </p>
          {mode === 'login' && <p className="muted" style={{ margin: 0, fontSize: 12, textAlign: 'center' }}>Демо: demo@livecode.local / demo12345</p>}
        </form>
      </section>
    </div>
  );
}
