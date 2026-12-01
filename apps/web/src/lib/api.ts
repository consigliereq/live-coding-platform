// Клиент API: токены интервьюера в localStorage (с автообновлением), токен кандидата — в sessionStorage вкладки.

const TOKENS_KEY = 'lcp.tokens';
const candidateKey = (sessionId: string) => `lcp.candidate.${sessionId}`;

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'INTERVIEWER';
  organizationId: string;
  organizationName?: string;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly data?: unknown,
  ) {
    super(message);
  }
}

export const tokens = {
  get(): Tokens | null {
    try {
      return JSON.parse(localStorage.getItem(TOKENS_KEY) ?? 'null');
    } catch {
      return null;
    }
  },
  set(t: Tokens | null) {
    if (t) localStorage.setItem(TOKENS_KEY, JSON.stringify(t));
    else localStorage.removeItem(TOKENS_KEY);
  },
  candidate(sessionId: string): string | null {
    return sessionStorage.getItem(candidateKey(sessionId));
  },
  setCandidate(sessionId: string, token: string) {
    sessionStorage.setItem(candidateKey(sessionId), token);
  },
};

let refreshing: Promise<boolean> | null = null;

async function refresh(): Promise<boolean> {
  const t = tokens.get();
  if (!t) return false;
  refreshing ??= fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: t.refreshToken }),
  })
    .then(async (r) => {
      if (!r.ok) {
        tokens.set(null);
        return false;
      }
      const data = await r.json();
      tokens.set({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      return true;
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

/** Актуальный access-токен интервьюера (обновляет, если истёк). */
export async function freshUserToken(): Promise<string | null> {
  const t = tokens.get();
  if (!t) return null;
  try {
    const payload = JSON.parse(atob(t.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp * 1000 - Date.now() < 30_000) {
      if (!(await refresh())) return null;
    }
  } catch {
    /* не JWT — пусть решит сервер */
  }
  return tokens.get()?.accessToken ?? null;
}

interface Options {
  method?: string;
  body?: unknown;
  /** Явный токен (например, кандидата). Иначе — токен интервьюера. */
  token?: string | null;
}

export async function api<T = any>(path: string, opts: Options = {}): Promise<T> {
  const explicit = opts.token !== undefined;
  const doFetch = (token: string | null) =>
    fetch(`/api${path}`, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });

  let res = await doFetch(explicit ? opts.token! : tokens.get()?.accessToken ?? null);
  if (res.status === 401 && !explicit && (await refresh())) {
    res = await doFetch(tokens.get()?.accessToken ?? null);
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join('; ') : data?.message ?? `Ошибка ${res.status}`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
