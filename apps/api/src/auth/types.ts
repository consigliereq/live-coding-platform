import type { UserRole } from '@prisma/client';

/** Токен интервьюера или администратора. */
export interface UserPrincipal {
  kind: 'user';
  sub: string;
  orgId: string;
  role: UserRole;
}

/** Токен кандидата: выдаётся по ссылке-приглашению и действует только в одной сессии. */
export interface CandidatePrincipal {
  kind: 'candidate';
  sub: string; // id сессии
  name: string;
}

export type Principal = UserPrincipal | CandidatePrincipal;
