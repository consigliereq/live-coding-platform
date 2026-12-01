import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ALLOW_CANDIDATE, IS_PUBLIC } from './decorators';
import type { Principal } from './types';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Нужен токен доступа');

    let principal: Principal & { typ?: string };
    try {
      principal = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Токен недействителен или истёк');
    }
    if (principal.typ !== 'access') throw new UnauthorizedException('Это не access-токен');

    if (principal.kind === 'candidate' && !this.reflector.getAllAndOverride<boolean>(ALLOW_CANDIDATE, targets)) {
      throw new ForbiddenException('Недоступно для кандидата');
    }

    req.principal = principal;
    return true;
  }
}
