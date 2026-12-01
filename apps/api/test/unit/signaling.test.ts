import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SignalingService } from '../../src/collab/signaling.service';

describe('SignalingService.iceServers — временные учётные данные TURN', () => {
  const service = new SignalingService({} as never, {} as never);

  it('выдаёт STUN и TURN', () => {
    const servers = service.iceServers('peer-1');
    expect(servers[0].urls.some((u) => u.startsWith('stun:'))).toBe(true);
    expect(servers[1].urls.some((u) => u.startsWith('turn:'))).toBe(true);
  });

  it('пароль — HMAC-SHA1 от логина по секрету (схема coturn use-auth-secret)', () => {
    process.env.TURN_SECRET = 'test-secret';
    const turn = service.iceServers('peer-2')[1];
    const expected = createHmac('sha1', 'test-secret').update(turn.username!).digest('base64');
    expect(turn.credential).toBe(expected);
    delete process.env.TURN_SECRET;
  });

  it('логин содержит срок действия в будущем (около 6 часов)', () => {
    const turn = service.iceServers('peer-3')[1];
    const expires = Number(turn.username!.split(':')[0]);
    const now = Date.now() / 1000;
    expect(expires).toBeGreaterThan(now + 5 * 3600);
    expect(expires).toBeLessThan(now + 7 * 3600);
  });
});
