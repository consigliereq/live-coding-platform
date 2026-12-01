import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { CodeRun, TestCase, TestResult } from '@prisma/client';
import type { Principal } from '../auth/types';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsService } from '../sessions/sessions.service';
import type { CreateRunDto } from './dto/run.dto';
import { RunnerQueueService } from './runner-queue.service';

type RunWithTests = CodeRun & { testResults: (TestResult & { testCase: Pick<TestCase, 'order' | 'isHidden'> })[] };

@Injectable()
export class RunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly runner: RunnerQueueService,
  ) {}

  async create(principal: Principal, sessionId: string, dto: CreateRunDto) {
    const session = await this.sessions.load(principal, sessionId);
    if (session.status === 'FINISHED') throw new BadRequestException('Сессия завершена');
    if (principal.kind === 'candidate' && session.status !== 'ACTIVE') {
      throw new BadRequestException('Сессия ещё не началась');
    }

    const isCandidate = principal.kind === 'candidate';
    const language = dto.language ?? session.language;
    const problem = await this.prisma.problem.findUniqueOrThrow({
      where: { id: session.problemId },
      include: {
        testCases: {
          // кандидат проверяет решение только на видимых тестах, интервьюер — на всех
          where: isCandidate ? { isHidden: false } : undefined,
          orderBy: { order: 'asc' },
        },
      },
    });
    if (dto.type === 'test' && problem.testCases.length === 0) {
      throw new BadRequestException('У задачи нет тестов');
    }

    const run = await this.prisma.codeRun.create({
      data: {
        sessionId,
        type: dto.type,
        language,
        code: dto.code,
        stdin: dto.type === 'run' ? dto.stdin ?? '' : null,
        status: 'running',
        createdBy: isCandidate ? 'CANDIDATE' : 'INTERVIEWER',
      },
    });

    const result = await this.runner
      .execute(run.id, {
        language,
        code: dto.code,
        stdin: dto.stdin,
        timeLimitMs: problem.timeLimitMs,
        tests:
          dto.type === 'test'
            ? problem.testCases.map((t) => ({
                id: t.id,
                input: t.input,
                expectedOutput: t.expectedOutput,
                hidden: t.isHidden,
              }))
            : undefined,
      })
      .catch(async (e) => {
        await this.prisma.codeRun.update({
          where: { id: run.id },
          data: { status: 'internal_error', stderr: e instanceof Error ? e.message : String(e) },
        });
        throw e;
      });

    const saved = await this.prisma.codeRun.update({
      where: { id: run.id },
      data: {
        status: result.status,
        stdout: result.stdout,
        stderr: result.stderr,
        compileOutput: result.compileOutput,
        exitCode: result.exitCode,
        timeMs: result.timeMs,
        testResults: result.tests
          ? {
              create: result.tests.map((t) => ({
                testCaseId: t.testCaseId,
                status: t.status,
                actualOutput: t.actualOutput,
                stderr: t.stderr,
                timeMs: t.timeMs,
              })),
            }
          : undefined,
      },
      include: { testResults: { include: { testCase: { select: { order: true, isHidden: true } } } } },
    });

    return this.present(principal, saved);
  }

  async get(principal: Principal, runId: string) {
    const run = await this.prisma.codeRun.findUnique({
      where: { id: runId },
      include: { testResults: { include: { testCase: { select: { order: true, isHidden: true } } } } },
    });
    if (!run) throw new NotFoundException('Запуск не найден');
    await this.sessions.load(principal, run.sessionId);
    if (principal.kind === 'candidate' && run.createdBy !== 'CANDIDATE' && run.type === 'test') {
      // результаты полного прогона интервьюера кандидату не показываем
      throw new ForbiddenException('Нет доступа к запуску');
    }
    return this.present(principal, run);
  }

  async list(principal: Principal, sessionId: string) {
    await this.sessions.load(principal, sessionId);
    const runs = await this.prisma.codeRun.findMany({
      where: {
        sessionId,
        ...(principal.kind === 'candidate' ? { OR: [{ createdBy: 'CANDIDATE' }, { type: 'run' }] } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { testResults: { include: { testCase: { select: { order: true, isHidden: true } } } } },
    });
    return runs.map((r) => this.present(principal, r));
  }

  /** Для кандидата прячем вывод скрытых тестов. */
  private present(principal: Principal, run: RunWithTests) {
    const hide = principal.kind === 'candidate';
    const tests = [...run.testResults]
      .sort((a, b) => a.testCase.order - b.testCase.order)
      .map((t) => ({
        testCaseId: t.testCaseId,
        order: t.testCase.order,
        hidden: t.testCase.isHidden,
        status: t.status,
        timeMs: t.timeMs,
        actualOutput: hide && t.testCase.isHidden ? undefined : t.actualOutput,
        stderr: hide && t.testCase.isHidden ? undefined : t.stderr,
      }));
    return {
      id: run.id,
      sessionId: run.sessionId,
      type: run.type,
      language: run.language,
      status: run.status,
      stdout: run.stdout,
      stderr: run.stderr,
      compileOutput: run.compileOutput,
      exitCode: run.exitCode,
      timeMs: run.timeMs,
      createdBy: run.createdBy,
      createdAt: run.createdAt,
      tests: run.type === 'test' ? tests : undefined,
      summary:
        run.type === 'test'
          ? { passed: tests.filter((t) => t.status === 'passed').length, total: tests.length }
          : undefined,
    };
  }
}
