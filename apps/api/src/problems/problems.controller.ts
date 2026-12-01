import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentPrincipal } from '../auth/decorators';
import type { UserPrincipal } from '../auth/types';
import { ProblemDto } from './dto/problem.dto';
import { ProblemsService } from './problems.service';

@ApiTags('problems')
@ApiBearerAuth()
@Controller('problems')
export class ProblemsController {
  constructor(private readonly problems: ProblemsService) {}

  @Get()
  list(@CurrentPrincipal() user: UserPrincipal, @Query('search') search?: string) {
    return this.problems.list(user, search);
  }

  @Post()
  create(@CurrentPrincipal() user: UserPrincipal, @Body() dto: ProblemDto) {
    return this.problems.create(user, dto);
  }

  @Get(':id')
  get(@CurrentPrincipal() user: UserPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.problems.get(user, id);
  }

  @Put(':id')
  update(@CurrentPrincipal() user: UserPrincipal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProblemDto) {
    return this.problems.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentPrincipal() user: UserPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.problems.remove(user, id);
  }
}
