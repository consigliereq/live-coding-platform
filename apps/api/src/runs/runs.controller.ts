import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowCandidate, CurrentPrincipal } from '../auth/decorators';
import type { Principal } from '../auth/types';
import { CreateRunDto } from './dto/run.dto';
import { RunsService } from './runs.service';

@ApiTags('runs')
@ApiBearerAuth()
@AllowCandidate()
@Controller()
export class RunsController {
  constructor(private readonly runs: RunsService) {}

  /** Запустить код (type=run) или прогнать тесты (type=test). Ответ приходит, когда runner закончит. */
  @Post('sessions/:id/runs')
  create(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateRunDto) {
    return this.runs.create(p, id, dto);
  }

  @Get('sessions/:id/runs')
  list(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.runs.list(p, id);
  }

  @Get('runs/:id')
  get(@CurrentPrincipal() p: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.runs.get(p, id);
  }
}
