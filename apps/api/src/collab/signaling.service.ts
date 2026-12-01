import { createHmac, randomUUID } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WebSocket, WebSocketServer } from 'ws';
import type { Principal } from '../auth/types';
import { PrismaService } from '../prisma/prisma.service';

const PING_MS = 25_000;
const MAX_PEERS = 4;
const TURN_TTL_S = 6 * 3600;

interface PeerInfo {
  peerId: string;
  name: string;
  role: 'interviewer' | 'candidate';
}

interface Peer extends PeerInfo {
  ws: WebSocket;
}

/** Типы сообщений, которые сервер пересылает между участниками. */
const RELAYED = new Set(['description', 'candidate', 'media-state']);

/**
 * Сигнальный сервер WebRTC: ws://host/ws/rooms/<sessionId>?token=...
 * Медиа идут напрямую между браузерами (или через TURN); сервер только знакомит участников
 * и пересылает SDP и ICE-кандидаты.
 */
@Injectable()
export class SignalingService implements OnModuleDestroy {
  private readonly log = new Logger('Signaling');
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  private readonly rooms = new Map<string, Map<string, Peer>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  attach(server: Server) {
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const match = /^\/ws\/rooms\/([0-9a-f-]{36})$/.exec(url.pathname);
      if (!match) return;
      this.authorize(match[1], url.searchParams.get('token'))
        .then((info) => {
          if (!info) {
            socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            socket.destroy();
            return;
          }
          this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, match[1], info));
        })
        .catch((e) => {
          this.log.error(`Ошибка авторизации: ${e}`);
          socket.destroy();
        });
    });
  }

  /** Конфигурация ICE: STUN и TURN с временными учётными данными (схема coturn use-auth-secret). */
  iceServers(peerId: string): RTCIceServerLike[] {
    const list = (v: string | undefined, def: string) =>
      (v ?? def).split(',').map((s) => s.trim()).filter(Boolean);
    const stun = list(process.env.STUN_URLS, 'stun:localhost:3478');
    const turn = list(process.env.TURN_URLS, 'turn:localhost:3478?transport=udp,turn:localhost:3478?transport=tcp');
    const secret = process.env.TURN_SECRET ?? 'livecode-turn-dev-secret';
    const username = `${Math.floor(Date.now() / 1000) + TURN_TTL_S}:${peerId}`;
    const credential = createHmac('sha1', secret).update(username).digest('base64');
    return [
      ...(stun.length ? [{ urls: stun }] : []),
      ...(turn.length ? [{ urls: turn, username, credential }] : []),
    ];
  }

  private async authorize(sessionId: string, token: string | null): Promise<Omit<PeerInfo, 'peerId'> | null> {
    if (!token) return null;
    let p: Principal & { typ?: string };
    try {
      p = await this.jwt.verifyAsync(token);
    } catch {
      return null;
    }
    if (p.typ !== 'access') return null;

    const session = await this.prisma.interviewSession.findUnique({
      where: { id: sessionId },
      select: { status: true, interviewer: { select: { organizationId: true } } },
    });
    if (!session || session.status === 'FINISHED') return null;

    if (p.kind === 'candidate') {
      return p.sub === sessionId ? { name: p.name, role: 'candidate' } : null;
    }
    if (session.interviewer.organizationId !== p.orgId) return null;
    const user = await this.prisma.user.findUnique({ where: { id: p.sub }, select: { name: true } });
    return user ? { name: user.name, role: 'interviewer' } : null;
  }

  private onConnection(ws: WebSocket, sessionId: string, info: Omit<PeerInfo, 'peerId'>) {
    const room = this.rooms.get(sessionId) ?? new Map<string, Peer>();
    if (room.size >= MAX_PEERS) {
      ws.close(4003, 'room is full');
      return;
    }
    this.rooms.set(sessionId, room);

    const peer: Peer = { ...info, peerId: randomUUID(), ws };
    const others = [...room.values()].map(({ peerId, name, role }) => ({ peerId, name, role }));
    room.set(peer.peerId, peer);

    this.send(ws, { type: 'welcome', peerId: peer.peerId, peers: others, iceServers: this.iceServers(peer.peerId) });
    this.broadcast(room, peer.peerId, { type: 'peer-joined', peer: { peerId: peer.peerId, name: peer.name, role: peer.role } });

    ws.on('message', (raw) => {
      let msg: { type?: string; to?: string; payload?: unknown };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg.type || !RELAYED.has(msg.type)) return;
      if (msg.to) {
        const target = room.get(msg.to);
        if (target) this.send(target.ws, { type: msg.type, from: peer.peerId, payload: msg.payload });
      } else {
        this.broadcast(room, peer.peerId, { type: msg.type, from: peer.peerId, payload: msg.payload });
      }
    });

    let alive = true;
    ws.on('pong', () => (alive = true));
    const ping = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, PING_MS);

    ws.on('close', () => {
      clearInterval(ping);
      room.delete(peer.peerId);
      this.broadcast(room, peer.peerId, { type: 'peer-left', peerId: peer.peerId });
      if (room.size === 0) this.rooms.delete(sessionId);
    });
  }

  /** Отключить всех участников (сессия завершена). */
  closeRoom(sessionId: string) {
    const room = this.rooms.get(sessionId);
    room?.forEach((p) => p.ws.close(4000, 'session finished'));
    this.rooms.delete(sessionId);
  }

  private broadcast(room: Map<string, Peer>, exceptId: string, msg: unknown) {
    room.forEach((p) => p.peerId !== exceptId && this.send(p.ws, msg));
  }

  private send(ws: WebSocket, msg: unknown) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  onModuleDestroy() {
    this.wss.clients.forEach((c) => c.terminate());
    this.wss.close();
  }
}

interface RTCIceServerLike {
  urls: string[];
  username?: string;
  credential?: string;
}
