import { ForbiddenException } from '@nestjs/common';
import type { Principal, UserPrincipal } from '../auth/types';

export function requireUser(p: Principal): UserPrincipal {
  if (p.kind !== 'user') throw new ForbiddenException('Недоступно для кандидата');
  return p;
}
