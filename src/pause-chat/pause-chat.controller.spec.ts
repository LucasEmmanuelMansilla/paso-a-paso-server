import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PauseChatController } from './pause-chat.controller';
import { PAUSE_CHAT_DEPS, PauseChatService } from './pause-chat.service';
import { createMemoryStore } from './store';

const INSTALLATION = '0f8fad5b-d9cb-469f-a165-70867728950e';
const CONVERSATION = '16fd2706-8baf-433b-82eb-8c7fada847da';

type TurnBody = { messageId: string; reply: string; urgent: boolean };

const context = {
  balanceMinutes: 3,
  stepsToday: 100,
  stepsForNextMinutes: 50,
  blockedApps: ['Instagram'],
  schedule: 'Todos los días',
};

/** Rutas HTTP tal como las llama la app (src/infrastructure/agent/pauseAgentApi.ts). */
describe('rutas /pause-chat', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PauseChatController],
      providers: [
        PauseChatService,
        {
          provide: PAUSE_CHAT_DEPS,
          useValue: {
            store: createMemoryStore().store,
            agent: {
              reply: () =>
                Promise.resolve({
                  reply: 'Lo pauso ya.',
                  urgent: true,
                  suggestion: 'none',
                }),
            },
            now: () => new Date('2026-11-26T12:00:00Z'),
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('un turno no necesita sesión y devuelve la respuesta del agente', async () => {
    const response = await request(app.getHttpServer())
      .post('/pause-chat/turn')
      .send({
        installationId: INSTALLATION,
        conversationId: CONVERSATION,
        origin: 'home',
        text: 'Mi hija tuvo un accidente',
        context,
      })
      .expect(200);
    expect(response.body).toMatchObject({
      reply: 'Lo pauso ya.',
      urgent: true,
      suggestion: null,
    });
    expect(typeof (response.body as TurnBody).messageId).toBe('string');
  });

  it('un cuerpo inválido devuelve 400', async () => {
    await request(app.getHttpServer())
      .post('/pause-chat/turn')
      .send({ text: 'hola' })
      .expect(400);
  });

  it('el resultado y la denuncia responden 204', async () => {
    const turn = await request(app.getHttpServer())
      .post('/pause-chat/turn')
      .send({
        installationId: INSTALLATION,
        conversationId: CONVERSATION,
        origin: 'settings',
        text: 'hola',
        context,
      });
    await request(app.getHttpServer())
      .post('/pause-chat/outcome')
      .send({
        installationId: INSTALLATION,
        conversationId: CONVERSATION,
        outcome: 'urgent',
      })
      .expect(204);
    await request(app.getHttpServer())
      .post('/pause-chat/report')
      .send({
        installationId: INSTALLATION,
        messageId: (turn.body as TurnBody).messageId,
      })
      .expect(204);
  });

  it('el borrado acepta DELETE con cuerpo y devuelve cuántas borró', async () => {
    await request(app.getHttpServer()).post('/pause-chat/turn').send({
      installationId: INSTALLATION,
      conversationId: CONVERSATION,
      origin: 'home',
      text: 'hola',
      context,
    });
    const response = await request(app.getHttpServer())
      .delete('/pause-chat/conversations')
      .send({ installationId: INSTALLATION })
      .expect(200);
    expect(response.body).toEqual({ deleted: 1 });
  });
});
