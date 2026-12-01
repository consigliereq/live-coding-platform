import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuthGuard } from './auth/auth.guard';
import { AuthModule } from './auth/auth.module';
import { CollabModule } from './collab/collab.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { ProblemsModule } from './problems/problems.module';
import { RunsModule } from './runs/runs.module';
import { SessionsModule } from './sessions/sessions.module';

@Module({
  imports: [
    JwtModule.register({ global: true, secret: process.env.JWT_SECRET ?? 'dev-secret' }),
    PrismaModule,
    AuthModule,
    ProblemsModule,
    SessionsModule,
    RunsModule,
    CollabModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
