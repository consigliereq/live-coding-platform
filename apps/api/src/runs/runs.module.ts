import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { RunnerQueueService } from './runner-queue.service';
import { RunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  imports: [SessionsModule],
  controllers: [RunsController],
  providers: [RunsService, RunnerQueueService],
})
export class RunsModule {}
