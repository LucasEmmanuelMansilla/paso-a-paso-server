import { AgentUnavailableError, type Agent, type AgentInput } from './agent';
import {
  INSTALLATION_TURNS_PER_HOUR,
  PauseChatService,
} from './pause-chat.service';
import { createMemoryStore } from './store';

const INSTALLATION = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER_INSTALLATION = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CONVERSATION = '16fd2706-8baf-433b-82eb-8c7fada847da';
const IP = '203.0.113.7';

const context = {
  balanceMinutes: 12,
  stepsToday: 4321,
  stepsForNextMinutes: 250,
  blockedApps: ['Instagram', 'TikTok'],
  schedule: 'Lunes a viernes de 9:00 a 18:00',
};

function setup(agent?: Agent) {
  const memory = createMemoryStore();
  const calls: AgentInput[] = [];
  const service = new PauseChatService({
    store: memory.store,
    agent: agent ?? {
      reply(input) {
        calls.push(input);
        return Promise.resolve({
          reply: '¿Y si usas 5 de tus minutos?',
          urgent: false,
          suggestion: 'use_minutes',
        });
      },
    },
    now: () => new Date('2026-11-26T12:00:00Z'),
  });
  return { service, memory, calls };
}

function turn(text: string, overrides: Record<string, unknown> = {}) {
  return {
    installationId: INSTALLATION,
    conversationId: CONVERSATION,
    origin: 'home',
    text,
    context,
    ...overrides,
  };
}

describe('turno de conversación', () => {
  it('responde y guarda el mensaje de la persona y la respuesta', async () => {
    const { service, memory } = setup();
    const result = await service.turn(turn('Quiero ver Instagram'), IP);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      urgent: false,
      suggestion: 'use_minutes',
    });
    expect(
      memory.snapshot().messages.map((message) => [message.role, message.text]),
    ).toEqual([
      ['user', 'Quiero ver Instagram'],
      ['assistant', '¿Y si usas 5 de tus minutos?'],
    ]);
  });

  it('no guarda pasos, minutos, apps ni horario', async () => {
    const { service, memory } = setup({
      reply: () =>
        Promise.resolve({
          reply: 'Entiendo.',
          urgent: false,
          suggestion: 'none',
        }),
    });
    const result = await service.turn(turn('me aburro'), IP);
    expect(result.body).toMatchObject({ suggestion: null });
    const saved = JSON.stringify(memory.snapshot());
    expect(saved).not.toContain('4321');
    expect(saved).not.toContain('TikTok');
    expect(saved).not.toContain('Lunes a viernes');
    expect(saved).not.toContain('balanceMinutes');
  });

  it('rechaza datos fuera de los acordados, como la app en primer plano', async () => {
    const { service } = setup();
    const result = await service.turn(
      turn('hola', {
        context: { ...context, foregroundApp: 'com.instagram.android' },
      }),
      IP,
    );
    expect(result.status).toBe(400);
  });

  it('rechaza mensajes vacíos o de más de 500 caracteres', async () => {
    const { service } = setup();
    expect((await service.turn(turn('   '), IP)).status).toBe(400);
    expect((await service.turn(turn('a'.repeat(501)), IP)).status).toBe(400);
  });

  it('cierra la conversación tras el tercer mensaje de la persona', async () => {
    const { service } = setup();
    for (const text of ['uno', 'dos', 'tres']) {
      expect((await service.turn(turn(text), IP)).status).toBe(200);
    }
    expect((await service.turn(turn('cuatro'), IP)).status).toBe(409);
  });

  it('pasa al agente el historial guardado, no uno enviado por la app', async () => {
    const { service, calls } = setup();
    await service.turn(turn('uno'), IP);
    await service.turn(turn('dos'), IP);
    const last = calls[calls.length - 1];
    expect(last.history.map((message) => message.text)).toEqual([
      'uno',
      '¿Y si usas 5 de tus minutos?',
    ]);
    expect(last.text).toBe('dos');
  });

  it('otra instalación no puede escribir en una conversación ajena', async () => {
    const { service } = setup();
    await service.turn(turn('uno'), IP);
    const result = await service.turn(
      turn('intruso', { installationId: OTHER_INSTALLATION }),
      IP,
    );
    expect(result.status).toBe(404);
  });

  it('si el agente no está disponible responde 503 y no guarda nada', async () => {
    const { service, memory } = setup({
      reply: () => Promise.reject(new AgentUnavailableError('timeout')),
    });
    const result = await service.turn(turn('hola'), IP);
    expect(result.status).toBe(503);
    expect(memory.snapshot().messages).toHaveLength(0);
  });

  it('un error inesperado responde 500 sin romper', async () => {
    const { service } = setup({
      reply: () => Promise.reject(new Error('fallo de base')),
    });
    expect((await service.turn(turn('hola'), IP)).status).toBe(500);
  });

  it('limita los turnos por instalación', async () => {
    const { service } = setup();
    let status = 0;
    for (let index = 0; index <= INSTALLATION_TURNS_PER_HOUR; index += 1) {
      const conversationId = `16fd2706-8baf-433b-82eb-${String(index).padStart(12, '0')}`;
      status = (await service.turn(turn('hola', { conversationId }), IP))
        .status;
    }
    expect(status).toBe(429);
  });
});

describe('resultado, denuncia y borrado', () => {
  it('guarda el resultado de la conversación', async () => {
    const { service, memory } = setup();
    await service.turn(turn('hola'), IP);
    const result = await service.outcome({
      installationId: INSTALLATION,
      conversationId: CONVERSATION,
      outcome: 'pause_anyway',
    });
    expect(result.status).toBe(204);
    expect(memory.snapshot().conversations[0].outcome).toBe('pause_anyway');
  });

  it('rechaza un resultado desconocido', async () => {
    const { service } = setup();
    const result = await service.outcome({
      installationId: INSTALLATION,
      conversationId: CONVERSATION,
      outcome: 'disabled_anyway',
    });
    expect(result.status).toBe(400);
  });

  it('marca para revisión la respuesta denunciada', async () => {
    const { service, memory } = setup();
    const { body } = await service.turn(turn('hola'), IP);
    const messageId = (body as { messageId: string }).messageId;
    const result = await service.report({
      installationId: INSTALLATION,
      messageId,
    });
    expect(result.status).toBe(204);
    expect(
      memory.snapshot().messages.find((message) => message.id === messageId)
        ?.reported,
    ).toBe(true);
  });

  it('no deja denunciar desde otra instalación', async () => {
    const { service } = setup();
    const { body } = await service.turn(turn('hola'), IP);
    const messageId = (body as { messageId: string }).messageId;
    const result = await service.report({
      installationId: OTHER_INSTALLATION,
      messageId,
    });
    expect(result.status).toBe(404);
  });

  it('borra todas las conversaciones de la instalación y solo esas', async () => {
    const { service, memory } = setup();
    await service.turn(turn('mía'), IP);
    await service.turn(
      turn('ajena', {
        installationId: OTHER_INSTALLATION,
        conversationId: '9b2f6c3e-1a4d-4e8f-9c7b-2d5e8f1a3b6c',
      }),
      IP,
    );
    const result = await service.deleteConversations({
      installationId: INSTALLATION,
    });
    expect(result).toEqual({ status: 200, body: { deleted: 1 } });
    const saved = memory.snapshot();
    expect(saved.conversations.map((item) => item.installationId)).toEqual([
      OTHER_INSTALLATION,
    ]);
    expect(saved.messages.map((message) => message.text)).not.toContain('mía');
  });

  it('después de borrar, una conversación nueva se guarda de nuevo', async () => {
    const { service, memory } = setup();
    await service.turn(turn('antes'), IP);
    await service.deleteConversations({ installationId: INSTALLATION });
    await service.turn(turn('después'), IP);
    expect(memory.snapshot().messages.map((message) => message.text)).toContain(
      'después',
    );
  });
});
