import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { UserPrincipal } from '../auth/types';
import { PrismaService } from '../prisma/prisma.service';
import type { ProblemDto } from './dto/problem.dto';

@Injectable()
export class ProblemsService {
  constructor(private readonly prisma: PrismaService) {}

  list(user: UserPrincipal, search?: string) {
    return this.prisma.problem.findMany({
      where: {
        organizationId: user.orgId,
        ...(search
          ? { OR: [{ title: { contains: search, mode: 'insensitive' } }, { tags: { has: search.toLowerCase() } }] }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        difficulty: true,
        tags: true,
        updatedAt: true,
        templates: { select: { language: true } },
        _count: { select: { testCases: true } },
      },
    });
  }

  async get(user: UserPrincipal, id: string) {
    const problem = await this.prisma.problem.findFirst({
      where: { id, organizationId: user.orgId },
      include: { templates: true, testCases: { orderBy: { order: 'asc' } } },
    });
    if (!problem) throw new NotFoundException('Задача не найдена');
    return problem;
  }

  async create(user: UserPrincipal, dto: ProblemDto) {
    this.validateTemplates(dto);
    return this.prisma.problem.create({
      data: {
        organizationId: user.orgId,
        authorId: user.sub,
        ...this.scalars(dto),
        templates: { create: dto.templates ?? [] },
        testCases: { create: dto.testCases.map((t, i) => ({ ...t, isHidden: t.isHidden ?? false, order: i })) },
      },
      include: { templates: true, testCases: { orderBy: { order: 'asc' } } },
    });
  }

  /** Полная замена задачи: шаблоны и тесты пересоздаются. */
  async update(user: UserPrincipal, id: string, dto: ProblemDto) {
    await this.get(user, id);
    this.validateTemplates(dto);
    return this.prisma.$transaction(async (tx) => {
      await tx.problemTemplate.deleteMany({ where: { problemId: id } });
      await tx.testCase.deleteMany({ where: { problemId: id } });
      return tx.problem.update({
        where: { id },
        data: {
          ...this.scalars(dto),
          templates: { create: dto.templates ?? [] },
          testCases: { create: dto.testCases.map((t, i) => ({ ...t, isHidden: t.isHidden ?? false, order: i })) },
        },
        include: { templates: true, testCases: { orderBy: { order: 'asc' } } },
      });
    });
  }

  async remove(user: UserPrincipal, id: string) {
    await this.get(user, id);
    const used = await this.prisma.interviewSession.count({ where: { problemId: id } });
    if (used > 0) throw new BadRequestException('Задача используется в собеседованиях, удалить нельзя');
    await this.prisma.problem.delete({ where: { id } });
    return { deleted: true };
  }

  private scalars(dto: ProblemDto) {
    return {
      title: dto.title,
      description: dto.description,
      difficulty: dto.difficulty ?? 'EASY',
      tags: (dto.tags ?? []).map((t) => t.toLowerCase()),
      timeLimitMs: dto.timeLimitMs ?? 2000,
      memoryLimitMb: dto.memoryLimitMb ?? 256,
    };
  }

  private validateTemplates(dto: ProblemDto) {
    const langs = (dto.templates ?? []).map((t) => t.language);
    if (new Set(langs).size !== langs.length) {
      throw new BadRequestException('Шаблон для каждого языка можно указать только один раз');
    }
  }
}
