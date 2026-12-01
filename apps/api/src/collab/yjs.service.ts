import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { WebSocket, WebSocketServer } from 'ws';
// Yjs и lib0 — ESM-пакеты с CommonJS-сборкой. API собирается в CommonJS, поэтому
// типы берём в режиме ESM, а сами модули загружаем через require (условие "require" в их exports).
import type * as DecodingNS from 'lib0/decoding' with { 'resolution-mode': 'import' };
import type * as EncodingNS from 'lib0/encoding' with { 'resolution-mode': 'import' };
import type * as AwarenessNS from 'y-protocols/awareness' with { 'resolution-mode': 'import' };
import type * as SyncNS from 'y-protocols/sync' with { 'resolution-mode': 'import' };
import type * as YNS from 'yjs' with { 'resolution-mode': 'import' };

/* eslint-disable @typescript-eslint/no-require-imports */
const decoding: typeof DecodingNS = require('lib0/decoding');
const encoding: typeof EncodingNS = require('lib0/encoding');
const awarenessProtocol: typeof AwarenessNS = require('y-protocols/awareness');
const syncProtocol: typeof SyncNS = require('y-protocols/sync');
const Y: typeof YNS = require('yjs');
/* eslint-enable @typescript-eslint/no-require-imports */
import type { Principal } from '../auth/types';
import { PrismaService } from '../prisma/prisma.service';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const SAVE_DEBOUNCE_MS = 3000;
const IDLE_UNLOAD_MS = 30_000;
const PING_MS = 30_000;

type RoomKind = 'code' | 'notes';

interface Room {
  name: string;
  sessionId: string;
  kind: RoomKind;
  doc: YNS.Doc;
  awareness: AwarenessNS.Awareness;
  conns: Map<WebSocket, Set<number>>;
  saveTimer?: NodeJS.Timeout;
  unloadTimer?: NodeJS.Timeout;
}

/**
 * Сервер совместного редактирования (протокол y-websocket).
 * Комнаты:
 *   <sessionId>        — код и общие данные (язык, чат, запуски), доступна интервьюеру и кандидату;
 *   <sessionId>.notes  — заметки интервьюера, кандидату недоступна.
 * Состояние сохраняется в БД с задержкой 3 с и при выходе последнего участника.
 */
@Injectable()
export class YjsService implements OnModuleDestroy {
  private readonly log = new Logger('Yjs');
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  private readonly rooms = new Map<string, Promise<Room>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  attach(server: Server) {
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (!url.pathname.startsWith('/yjs/')) return; // другие апгрейды не трогаем
      this.authorize(url)
        .then((access) => {
          if (!access) {
            socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            socket.destroy();
            return;
          }
          this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, access.roomName, access.sessionId, access.kind));
        })
        .catch((e) => {
          this.log.error(`Ошибка авторизации WebSocket: ${e}`);
          socket.destroy();
        });
    });
  }

  /** Текущий код комнаты, если она загружена в память. */
  async getCode(sessionId: string): Promise<string | undefined> {
    const room = await this.rooms.get(sessionId);
    return room?.doc.getText('code').toString();
  }

  /** Сообщить участникам, что сессия завершена, и сохранить состояние. */
  async markEnded(sessionId: string) {
    const room = await this.rooms.get(sessionId);
    if (!room) return;
    room.doc.getMap('meta').set('ended', true);
    await this.save(room);
  }

  private async authorize(url: URL): Promise<{ roomName: string; sessionId: string; kind: RoomKind } | null> {
    const roomName = decodeURIComponent(url.pathname.slice('/yjs/'.length));
    const [sessionId, suffix] = roomName.split('.');
    const kind: RoomKind = suffix === 'notes' ? 'notes' : 'code';
    if (!/^[0-9a-f-]{36}$/.test(sessionId) || (suffix && suffix !== 'notes')) return null;

    const token = url.searchParams.get('token');
    if (!token) return null;
    let principal: Principal & { typ?: string };
    try {
      principal = await this.jwt.verifyAsync(token);
    } catch {
      return null;
    }
    if (principal.typ !== 'access') return null;

    const session = await this.prisma.interviewSession.findUnique({
      where: { id: sessionId },
      select: { status: true, interviewer: { select: { organizationId: true } } },
    });
    if (!session) return null;

    if (principal.kind === 'candidate') {
      if (principal.sub !== sessionId || kind !== 'code' || session.status === 'FINISHED') return null;
    } else if (session.interviewer.organizationId !== principal.orgId) {
      return null;
    }
    return { roomName, sessionId, kind };
  }

  private getRoom(name: string, sessionId: string, kind: RoomKind): Promise<Room> {
    let p = this.rooms.get(name);
    if (!p) {
      p = this.loadRoom(name, sessionId, kind);
      this.rooms.set(name, p);
      p.catch(() => this.rooms.delete(name));
    }
    return p;
  }

  private async loadRoom(name: string, sessionId: string, kind: RoomKind): Promise<Room> {
    const doc = new Y.Doc();
    const session = await this.prisma.interviewSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: { problem: { include: { templates: true } }, feedback: true },
    });

    if (kind === 'code') {
      if (session.yjsSnapshot) {
        Y.applyUpdate(doc, new Uint8Array(session.yjsSnapshot));
      } else {
        const template = session.problem.templates.find((t) => t.language === session.language);
        doc.transact(() => {
          doc.getText('code').insert(0, template?.starterCode ?? '');
          doc.getMap('meta').set('language', session.language);
        });
      }
    } else if (session.feedback?.notes) {
      doc.getText('notes').insert(0, session.feedback.notes);
    }

    const room: Room = {
      name,
      sessionId,
      kind,
      doc,
      awareness: new awarenessProtocol.Awareness(doc),
      conns: new Map(),
    };
    room.awareness.setLocalState(null); // у сервера нет своего курсора

    doc.on('update', (update: Uint8Array) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      this.broadcast(room, encoding.toUint8Array(encoder));
      this.scheduleSave(room);
    });

    room.awareness.on(
      'update',
      ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
        const changed = [...added, ...updated, ...removed];
        if (origin instanceof WebSocket) {
          const ids = room.conns.get(origin);
          if (ids) {
            added.forEach((id) => ids.add(id));
            removed.forEach((id) => ids.delete(id));
          }
        }
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(room.awareness, changed));
        this.broadcast(room, encoding.toUint8Array(encoder));
      },
    );

    this.log.log(`Комната ${name} загружена`);
    return room;
  }

  private onConnection(ws: WebSocket, roomName: string, sessionId: string, kind: RoomKind) {
    ws.binaryType = 'arraybuffer';
    const pending: Uint8Array[] = [];
    let room: Room | undefined;

    ws.on('message', (data: ArrayBuffer) => {
      const msg = new Uint8Array(data);
      if (room) this.onMessage(room, ws, msg);
      else pending.push(msg);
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
      if (room) this.onClose(room, ws);
    });

    this.getRoom(roomName, sessionId, kind)
      .then((r) => {
        room = r;
        if (r.unloadTimer) clearTimeout(r.unloadTimer);
        r.conns.set(ws, new Set());

        // шаг 1 синхронизации и текущие курсоры
        const sync = encoding.createEncoder();
        encoding.writeVarUint(sync, MESSAGE_SYNC);
        syncProtocol.writeSyncStep1(sync, r.doc);
        this.send(ws, encoding.toUint8Array(sync));

        const states = r.awareness.getStates();
        if (states.size > 0) {
          const aw = encoding.createEncoder();
          encoding.writeVarUint(aw, MESSAGE_AWARENESS);
          encoding.writeVarUint8Array(aw, awarenessProtocol.encodeAwarenessUpdate(r.awareness, [...states.keys()]));
          this.send(ws, encoding.toUint8Array(aw));
        }
        pending.splice(0).forEach((m) => this.onMessage(r, ws, m));
      })
      .catch((e) => {
        this.log.error(`Не удалось загрузить комнату ${roomName}: ${e}`);
        ws.close(1011, 'room load failed');
      });
  }

  private onMessage(room: Room, ws: WebSocket, message: Uint8Array) {
    try {
      const decoder = decoding.createDecoder(message);
      const encoder = encoding.createEncoder();
      const type = decoding.readVarUint(decoder);
      if (type === MESSAGE_SYNC) {
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, room.doc, ws);
        if (encoding.length(encoder) > 1) this.send(ws, encoding.toUint8Array(encoder));
      } else if (type === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(decoder), ws);
      }
    } catch (e) {
      this.log.warn(`Некорректное сообщение в ${room.name}: ${e}`);
    }
  }

  private onClose(room: Room, ws: WebSocket) {
    const ids = room.conns.get(ws);
    room.conns.delete(ws);
    if (ids?.size) awarenessProtocol.removeAwarenessStates(room.awareness, [...ids], null);
    if (room.conns.size === 0) {
      void this.save(room);
      room.unloadTimer = setTimeout(() => {
        if (room.conns.size === 0) {
          this.rooms.delete(room.name);
          room.doc.destroy();
          this.log.log(`Комната ${room.name} выгружена`);
        }
      }, IDLE_UNLOAD_MS);
    }
  }

  private broadcast(room: Room, message: Uint8Array) {
    room.conns.forEach((_, conn) => this.send(conn, message));
  }

  private send(ws: WebSocket, message: Uint8Array) {
    if (ws.readyState === WebSocket.OPEN) ws.send(message, (err) => err && ws.close());
  }

  private scheduleSave(room: Room) {
    if (room.saveTimer) clearTimeout(room.saveTimer);
    room.saveTimer = setTimeout(() => void this.save(room), SAVE_DEBOUNCE_MS);
  }

  private async save(room: Room) {
    if (room.saveTimer) clearTimeout(room.saveTimer);
    room.saveTimer = undefined;
    try {
      if (room.kind === 'code') {
        const language = room.doc.getMap('meta').get('language');
        await this.prisma.interviewSession.update({
          where: { id: room.sessionId },
          data: {
            yjsSnapshot: Y.encodeStateAsUpdate(room.doc),
            finalCode: room.doc.getText('code').toString(),
            ...(typeof language === 'string' && ['python', 'javascript', 'java', 'cpp'].includes(language)
              ? { language: language as 'python' }
              : {}),
          },
        });
      } else {
        const session = await this.prisma.interviewSession.findUniqueOrThrow({
          where: { id: room.sessionId },
          select: { interviewerId: true },
        });
        const notes = room.doc.getText('notes').toString();
        await this.prisma.feedback.upsert({
          where: { sessionId: room.sessionId },
          create: { sessionId: room.sessionId, authorId: session.interviewerId, notes },
          update: { notes },
        });
      }
    } catch (e) {
      this.log.error(`Не удалось сохранить ${room.name}: ${e}`);
    }
  }

  async onModuleDestroy() {
    const rooms = await Promise.allSettled([...this.rooms.values()]);
    await Promise.all(rooms.map((r) => (r.status === 'fulfilled' ? this.save(r.value) : undefined)));
    this.wss.clients.forEach((c) => c.terminate());
    this.wss.close();
  }
}
