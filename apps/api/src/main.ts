import './load-env';
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { SignalingService } from './collab/signaling.service';
import { YjsService } from './collab/yjs.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
  app.enableCors({ origin: process.env.APP_URL ?? 'http://localhost:5173', credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();

  const swagger = new DocumentBuilder()
    .setTitle('LiveCode API')
    .setDescription('API платформы технических собеседований')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, swagger));

  // WebSocket синхронизации кода: ws://host/yjs/<sessionId>?token=...
  app.get(YjsService).attach(app.getHttpServer());
  // Сигнальный сервер WebRTC: ws://host/ws/rooms/<sessionId>?token=...
  app.get(SignalingService).attach(app.getHttpServer());

  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port);
  console.log(`API запущен на http://localhost:${port}/api (документация: /api/docs)`);
}

bootstrap();
