import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { loadConfig } from './config';

async function bootstrap(): Promise<void> {
  const config = loadConfig(process.env); // fail fast on an unknown CATALOGUE_QUERY
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
  app.set('query parser', 'simple'); // strings or string arrays only, never nested objects
  app.set('etag', false);
  app.disable('x-powered-by');
  if (config.logRequests) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      res.on('finish', () => console.log(`${res.statusCode} ${req.method} ${req.originalUrl}`));
      next();
    });
  }
  app.enableShutdownHooks();
  await app.listen(config.port);
  console.log(`API listening on ${config.port} (CATALOGUE_QUERY=${config.catalogueQuery})`);
}

bootstrap().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
