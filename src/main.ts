import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });
  const http = app.getHttpAdapter().getInstance() as {
    disable?: (name: string) => void;
  };
  http.disable?.('x-powered-by');
  const port = Number(process.env.PORT ?? 3000);

  await app.listen(port, '0.0.0.0');
  console.log(`Servidor NestJS escuchando en http://0.0.0.0:${port}`);
}

void bootstrap();
