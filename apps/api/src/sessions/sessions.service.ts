import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { SignalingService } from '../collab/signaling.service';
import { YjsService } from '../collab/yjs.service';
import type { Principal, UserPrincipal } from '../auth/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateSessionDto, FeedbackDto, FinishSessionDto } from './dto/session.dto';

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly yjs: YjsService,
    private readonly signaling: SignalingService,
  ) {}

  private appUrl() {
    return process.env.APP_URL ?? 'http://localhost:5173';
  }

  async create(user: UserPrincipal, dto: CreateSessionDto) {
    const problem = await this.prisma.problem.findFirst({ where: { id: dto.problemId, organizationId: user.orgId } });
    if (!problem) throw new NotFoundException('Задача не найдена');

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null;
    const session = await this.prisma.interviewSession.create({
      data: {
        interviewerId: user.sub,
        problemId: problem.id,
        language: dto.language,
        candidateName: dto.candidateName,
        candidateEmail: dto.candidateEmail,
        startsAt,
        durationMin: dto.durationMin ?? 60,
        inviteToken: randomBytes(12).toString('base64url'),
        inviteExpiresAt: new Date((startsAt?.getTime() ?? Date.now()) + INVITE_TTL_MS),
      },
    });
    return { ...session, inviteUrl: `${this.appUrl()}/j/${session.inviteToken}` };
  }

  list(user: UserPrincipal, status?: string) {
    return this.prisma.interviewSession.findMany({
      where: {
        interviewer: { organizationId: user.orgId },
        ...(status ? { status: status as never } : {}),
      },
      orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        status: true,
        language: true,
        candidateName: true,
        candidateEmail: true,
        startsAt: true,
        startedAt: true,
        endedAt: true,
        durationMin: true,
        problem: { select: { id: true, title: true } },
        interviewer: { select: { id: true, name: true } },
        feedback: { select: { decision: true, score: true } },
      },
    });
  }

  /** Проверяет доступ к сессии и возвращает её. Кандидат видит только свою сессию. */
  async load(principal: Principal, id: string) {
    const session = await this.prisma.interviewSession.findUnique({
      where: { id },
      include: { interviewer: { select: { id: true, name: true, organizationId: true } } },
    });
    if (!session) throw new NotFoundException('Сессия не найдена');
    if (principal.kind === 'candidate' && principal.sub !== id) throw new ForbiddenException('Нет доступа к сессии');
    if (principal.kind === 'user' && session.interviewer.organizationId !== principal.orgId) {
      throw new ForbiddenException('Нет доступа к сессии');
    }
    return session;
  }

  /** Данные комнаты. Кандидат не видит скрытые тесты. */
  async get(principal: Principal, id: string) {
    const session = await this.load(principal, id);
    const isCandidate = principal.kind === 'candidate';
    const problem = await this.prisma.problem.findUniqueOrThrow({
      where: { id: session.problemId },
      include: {
        templates: true,
        testCases: {
          where: isCandidate ? { isHidden: false } : undefined,
          orderBy: { order: 'asc' },
        },
      },
    });
    const hiddenCount = isCandidate
      ? await this.prisma.testCase.count({ where: { problemId: problem.id, isHidden: true } })
      : problem.testCases.filter((t) => t.isHidden).length;

    const { inviteToken, interviewer, yjsSnapshot: _snapshot, ...rest } = session;
    return {
      ...rest,
      interviewer: { id: interviewer.id, name: interviewer.name },
      ...(isCandidate ? {} : { inviteUrl: `${this.appUrl()}/j/${inviteToken}` }),
      problem: { ...problem, hiddenTestCount: hiddenCount },
    };
  }

  /** Публичный предпросмотр приглашения (для лобби кандидата). */
  async preview(token: string) {
    const session = await this.findByInvite(token);
    return {
      id: session.id,
      status: session.status,
      language: session.language,
      candidateName: session.candidateName,
      startsAt: session.startsAt,
      durationMin: session.durationMin,
      interviewerName: session.interviewer.name,
      problemTitle: session.problem.title,
    };
  }

  /** Кандидат входит по ссылке: сессия становится активной, выдаётся токен кандидата. */
  async join(token: string, name?: string) {
    const session = await this.findByInvite(token);
    const candidateName = name ?? session.candidateName ?? 'Кандидат';
    await this.prisma.interviewSession.update({
      where: { id: session.id },
      data: {
        candidateName,
        status: 'ACTIVE',
        startedAt: session.startedAt ?? new Date(),
      },
    });
    const accessToken = await this.auth.candidateToken(session.id, candidateName);
    return { accessToken, sessionId: session.id };
  }

  async finish(user: UserPrincipal, id: string, dto: FinishSessionDto) {
    const session = await this.load(user, id);
    if (session.status === 'FINISHED') throw new BadRequestException('Сессия уже завершена');
    // код берём из живого документа редактора, если комната открыта
    const liveCode = await this.yjs.getCode(id);
    await this.yjs.markEnded(id);
    this.signaling.closeRoom(id);
    return this.prisma.interviewSession.update({
      where: { id },
      data: { status: 'FINISHED', endedAt: new Date(), finalCode: liveCode ?? dto.finalCode ?? session.finalCode },
      select: { id: true, status: true, endedAt: true },
    });
  }

  async saveFeedback(user: UserPrincipal, id: string, dto: FeedbackDto) {
    await this.load(user, id);
    return this.prisma.feedback.upsert({
      where: { sessionId: id },
      create: { sessionId: id, authorId: user.sub, notes: dto.notes ?? '', score: dto.score, decision: dto.decision },
      update: { notes: dto.notes, score: dto.score, decision: dto.decision },
    });
  }

  async report(user: UserPrincipal, id: string) {
    await this.load(user, id);
    const session = await this.prisma.interviewSession.findUniqueOrThrow({
      where: { id },
      include: {
        interviewer: { select: { id: true, name: true } },
        problem: { select: { id: true, title: true, difficulty: true } },
        feedback: true,
        runs: {
          orderBy: { createdAt: 'desc' },
          include: { testResults: { include: { testCase: { select: { order: true, isHidden: true } } } } },
        },
      },
    });
    const lastTest = session.runs.find((r) => r.type === 'test');
    const { inviteToken: _t, yjsSnapshot: _s, ...rest } = session;
    return {
      ...rest,
      summary: {
        runs: session.runs.length,
        lastTest: lastTest
          ? {
              passed: lastTest.testResults.filter((t) => t.status === 'passed').length,
              total: lastTest.testResults.length,
            }
          : null,
        durationMin:
          session.startedAt && session.endedAt
            ? Math.round((session.endedAt.getTime() - session.startedAt.getTime()) / 60000)
            : null,
      },
    };
  }

  private async findByInvite(token: string) {
    const session = await this.prisma.interviewSession.findUnique({
      where: { inviteToken: token },
      include: { interviewer: { select: { name: true } }, problem: { select: { title: true } } },
    });
    if (!session) throw new NotFoundException('Приглашение не найдено');
    if (session.status === 'FINISHED') throw new GoneException('Собеседование уже завершено');
    if (session.inviteExpiresAt < new Date()) throw new GoneException('Срок действия приглашения истёк');
    return session;
  }
}
