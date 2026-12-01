import 'reflect-metadata';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

// .env лежит в корне репозитория; npm запускает API из apps/api
config({ path: resolve(process.cwd(), '../../.env') });

async function bootstrap() {
  // AppModule импортируется после загрузки .env, чтобы модули видели переменные окружения
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
  app.enableCors({ origin: process.env.APP_URL ?? 'http://localhost:5173', credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  const swagger = new DocumentBuilder()
    .setTitle('LiveCode API')
    .setDescription('API платформы технических собеседований')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, swagger));

  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port);
  console.log(`API запущен на http://localhost:${port}/api (документация: /api/docs)`);
}

bootstrap();
