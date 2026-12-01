import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import type { LoginDto, RegisterDto } from './dto/auth.dto';
import type { CandidatePrincipal, UserPrincipal } from './types';

const ACCESS_TTL = '15m';
const REFRESH_TTL = '7d';
const CANDIDATE_TTL = '6h';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  private get refreshSecret() {
    return process.env.JWT_REFRESH_SECRET ?? `${process.env.JWT_SECRET ?? 'dev-secret'}-refresh`;
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Пользователь с таким email уже есть');
    }
    const user = await this.prisma.user.create({
      data: {
        email,
        name: dto.name,
        passwordHash: await hash(dto.password, 10),
        role: 'ADMIN',
        organization: { create: { name: dto.organizationName ?? `Команда ${dto.name}` } },
      },
    });
    return this.issue(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (!user || !(await compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Неверный email или пароль');
    }
    return this.issue(user);
  }

  async refresh(refreshToken: string) {
    let payload: { sub: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(refreshToken, { secret: this.refreshSecret });
    } catch {
      throw new UnauthorizedException('Refresh-токен недействителен');
    }
    if (payload.typ !== 'refresh') throw new UnauthorizedException('Это не refresh-токен');
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) throw new UnauthorizedException('Пользователь не найден');
    return this.issue(user);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { organization: true },
    });
    return this.publicUser(user);
  }

  /** Токен кандидата для одной сессии. */
  candidateToken(sessionId: string, name: string) {
    const payload: CandidatePrincipal & { typ: 'access' } = { kind: 'candidate', sub: sessionId, name, typ: 'access' };
    return this.jwt.signAsync(payload, { expiresIn: CANDIDATE_TTL });
  }

  private async issue(user: User) {
    const payload: UserPrincipal & { typ: 'access' } = {
      kind: 'user',
      sub: user.id,
      orgId: user.organizationId,
      role: user.role,
      typ: 'access',
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, { expiresIn: ACCESS_TTL }),
      this.jwt.signAsync({ sub: user.id, typ: 'refresh' }, { secret: this.refreshSecret, expiresIn: REFRESH_TTL }),
    ]);
    const organization = await this.prisma.organization.findUnique({ where: { id: user.organizationId } });
    return { accessToken, refreshToken, user: this.publicUser({ ...user, organization: organization ?? undefined }) };
  }

  private publicUser(user: User & { organization?: { id: string; name: string } }) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: user.organizationId,
      organizationName: user.organization?.name,
    };
  }
}
