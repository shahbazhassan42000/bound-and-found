import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import { json, type NextFunction, type Request, type Response } from 'express';
import { AppModule } from './app.module.js';
import type { Auth } from './auth/auth.js';
import { AUTH } from './auth/auth.token.js';
import { validationPipe } from './common/validation.js';
import { env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  app.disable('x-powered-by');

  // Nearly every reply is about one person, so nothing on the way may keep it.
  // Covers are the exception, and set their own.
  app.use('/api', (_: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  // Better Auth reads the raw request, so it goes in ahead of the JSON parser.
  const express = app.getHttpAdapter().getInstance();
  express.all('/api/auth/*splat', toNodeHandler(app.get<Auth>(AUTH)));
  app.use(json({ limit: '1mb' }));

  app.useGlobalPipes(validationPipe);
  app.enableShutdownHooks();
  await app.listen(env.PORT);
}

// Not awaited: Vercel only opens the server once this file has finished loading.
void bootstrap();
