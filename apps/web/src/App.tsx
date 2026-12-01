import { useEffect, useState } from 'react';

export function App() {
  const [api, setApi] = useState<'loading' | 'ok' | 'down'>('loading');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => setApi(r.ok ? 'ok' : 'down'))
      .catch(() => setApi('down'));
  }, []);

  return (
    <main className="placeholder">
      <h1>LiveCode</h1>
      <p>Каркас фронтенда работает. Экраны появятся на следующих этапах.</p>
      <p>
        API: <strong className={`status status-${api}`}>{api === 'loading' ? 'проверяю…' : api === 'ok' ? 'доступен' : 'недоступен'}</strong>
      </p>
    </main>
  );
}
