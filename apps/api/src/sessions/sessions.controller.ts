import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowCandidate, CurrentPrincipal, Public } from '../auth/decorators';
import type { Principal, UserPrincipal } from '../auth/types';
import { CreateSessionDto, FeedbackDto, FinishSessionDto, JoinSessionDto, ListSessionsQuery } from './dto/session.dto';
import { SessionsService } from './sessions.service';

@ApiTags('sessions')
@ApiBearerAuth()
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Post()
  create(@CurrentPrincipal() user: UserPrincipal, @Body() dto: CreateSessionDto) {
    return this.sessions.create(user, dto);
  }

  @Get()
  list(@CurrentPrincipal() user: UserPrincipal, @Query() q: ListSessionsQuery) {
    return this.sessions.list(user, q.status);
  }

  @Public()
  @Get('invite/:token')
  preview(@Param('token') token: string) {
    return this.sessions.preview(token);
  }

  @Public()
  @HttpCode(200)
  @Post('invite/:token/join')
  join(@Param('token') token: string, @Body() dto: JoinSessionDto) {
    return this.sessions.join(token, dto.name);
  }

  @AllowCandidate()
  @Get(':id')
  get(@CurrentPrincipal() principal: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.get(principal, id);
  }

  @HttpCode(200)
  @Post(':id/finish')
  finish(@CurrentPrincipal() user: UserPrincipal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FinishSessionDto) {
    return this.sessions.finish(user, id, dto);
  }

  @Put(':id/feedback')
  feedback(@CurrentPrincipal() user: UserPrincipal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FeedbackDto) {
    return this.sessions.saveFeedback(user, id, dto);
  }

  @Get(':id/report')
  report(@CurrentPrincipal() user: UserPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.report(user, id);
  }
}
