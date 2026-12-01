import { useEffect, useState, useSyncExternalStore } from 'react';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';

export type ConnStatus = 'connecting' | 'connected' | 'disconnected';

export interface Collab {
  doc: Y.Doc;
  provider: WebsocketProvider;
}

const wsBase = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/yjs`;

/** Подключение к комнате Yjs. getToken вызывается при каждом переподключении. */
export function useYjsRoom(room: string | null, getToken: () => Promise<string | null>) {
  const [collab, setCollab] = useState<Collab | null>(null);
  const [status, setStatus] = useState<ConnStatus>('connecting');
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    if (!room) return;
    let disposed = false;
    let provider: WebsocketProvider | null = null;
    const doc = new Y.Doc();

    getToken().then((token) => {
      if (disposed || !token) return;
      provider = new WebsocketProvider(wsBase(), room, doc, { params: { token } });
      const p = provider;
      p.on('status', ({ status: s }: { status: ConnStatus }) => {
        setStatus(s);
        if (s === 'disconnected') {
          // токен интервьюера живёт 15 минут — обновляем перед переподключением
          getToken().then((t) => {
            if (!t) return;
            p.params.token = t;
            try {
              (p as unknown as { url: string }).url = `${wsBase()}/${room}?token=${encodeURIComponent(t)}`;
            } catch {
              /* в новых версиях url вычисляется из params */
            }
          });
        }
      });
      p.on('sync', (isSynced: boolean) => setSynced(isSynced));
      setCollab({ doc, provider: p });
    });

    return () => {
      disposed = true;
      provider?.destroy();
      doc.destroy();
      setCollab(null);
      setSynced(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  return { collab, status, synced };
}

/** Подписка на Y.Array как на React-состояние. */
export function useYArray<T>(arr: Y.Array<T> | undefined): T[] {
  return useSyncExternalStore(
    (cb) => {
      if (!arr) return () => {};
      arr.observe(cb);
      return () => arr.unobserve(cb);
    },
    () => (arr ? cachedArray(arr) : EMPTY),
  );
}

const EMPTY: never[] = [];
const arrayCache = new WeakMap<Y.Array<unknown>, { len: number; snapshot: unknown[]; version: unknown }>();
function cachedArray<T>(arr: Y.Array<T>): T[] {
  const c = arrayCache.get(arr as Y.Array<unknown>);
  // Y.Array только дописывается в наших сценариях, поэтому длины достаточно для инвалидации
  if (c && c.len === arr.length) return c.snapshot as T[];
  const snapshot = arr.toArray();
  arrayCache.set(arr as Y.Array<unknown>, { len: arr.length, snapshot, version: null });
  return snapshot;
}

/** Подписка на значение в Y.Map. */
export function useYMapValue<T>(map: Y.Map<unknown> | undefined, key: string): T | undefined {
  return useSyncExternalStore(
    (cb) => {
      if (!map) return () => {};
      map.observe(cb);
      return () => map.unobserve(cb);
    },
    () => map?.get(key) as T | undefined,
  );
}

export interface PeerState {
  clientId: number;
  user?: { name: string; color: string; role: 'interviewer' | 'candidate' };
  running?: string | null;
}

/** Участники комнаты из awareness. */
export function usePeers(provider: WebsocketProvider | undefined): PeerState[] {
  const [peers, setPeers] = useState<PeerState[]>([]);
  useEffect(() => {
    if (!provider) return;
    const update = () =>
      setPeers(
        [...provider.awareness.getStates().entries()]
          .map(([clientId, s]) => ({ clientId, ...(s as Omit<PeerState, 'clientId'>) }))
          .filter((p) => p.user),
      );
    provider.awareness.on('change', update);
    update();
    return () => provider.awareness.off('change', update);
  }, [provider]);
  return peers;
}
