import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Principal } from './types';

export const IS_PUBLIC = 'isPublic';
export const ALLOW_CANDIDATE = 'allowCandidate';

/** Эндпоинт доступен без токена. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Эндпоинт доступен и кандидату (по умолчанию — только интервьюерам). */
export const AllowCandidate = () => SetMetadata(ALLOW_CANDIDATE, true);

/** Текущий пользователь или кандидат из JWT. */
export const CurrentPrincipal = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Principal => ctx.switchToHttp().getRequest().principal,
);
