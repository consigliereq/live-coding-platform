import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AuthGuard } from '../../src/auth/auth.guard';
import { ALLOW_CANDIDATE, IS_PUBLIC } from '../../src/auth/decorators';

function makeGuard(payload: unknown, meta: Record<string, boolean> = {}) {
  const jwt = {
    verifyAsync: async (token: string) => {
      if (token !== 'valid') throw new Error('bad token');
      return payload;
    },
  };
  const reflector = { getAllAndOverride: (key: string) => meta[key] ?? false };
  return new AuthGuard(jwt as never, reflector as never);
}

function ctx(authorization?: string) {
  const req: Record<string, unknown> = { headers: authorization ? { authorization } : {} };
  return {
    req,
    context: {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => req }),
    } as never,
  };
}

const user = { kind: 'user', sub: 'u1', orgId: 'o1', role: 'ADMIN', typ: 'access' };
const candidate = { kind: 'candidate', sub: 's1', name: 'Кандидат', typ: 'access' };

describe('AuthGuard', () => {
  it('пропускает публичные эндпоинты без токена', async () => {
    await expect(makeGuard(user, { [IS_PUBLIC]: true }).canActivate(ctx().context)).resolves.toBe(true);
  });

  it('без токена — 401', async () => {
    await expect(makeGuard(user).canActivate(ctx().context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('с неверным токеном — 401', async () => {
    await expect(makeGuard(user).canActivate(ctx('Bearer nope').context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refresh-токен вместо access — 401', async () => {
    const g = makeGuard({ ...user, typ: 'refresh' });
    await expect(g.canActivate(ctx('Bearer valid').context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('интервьюер проходит и попадает в request.principal', async () => {
    const { req, context } = ctx('Bearer valid');
    await expect(makeGuard(user).canActivate(context)).resolves.toBe(true);
    expect(req.principal).toMatchObject({ kind: 'user', sub: 'u1' });
  });

  it('кандидат не проходит туда, где кандидатам нельзя — 403', async () => {
    await expect(makeGuard(candidate).canActivate(ctx('Bearer valid').context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('кандидат проходит туда, где разрешено (@AllowCandidate)', async () => {
    await expect(makeGuard(candidate, { [ALLOW_CANDIDATE]: true }).canActivate(ctx('Bearer valid').context)).resolves.toBe(true);
  });
});
