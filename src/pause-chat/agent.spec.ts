import type Anthropic from '@anthropic-ai/sdk';
import {
  AgentUnavailableError,
  buildMessages,
  createClaudeAgent,
  PAUSE_CHAT_MODEL,
  parseAgentResponse,
} from './agent';
import { OPENING_QUESTION } from './contract';
import { SYSTEM_PROMPT } from './prompt';

const context = {
  balanceMinutes: 0,
  stepsToday: 1200,
  stepsForNextMinutes: 300,
  blockedApps: ['Instagram'],
  schedule: 'Todos los días',
};

function textResponse(payload: unknown, stop_reason = 'end_turn') {
  return {
    stop_reason,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

function fakeClient(create: (body: Record<string, unknown>) => unknown) {
  return {
    beta: { messages: { create } },
  } as unknown as Anthropic;
}

describe('respuesta del modelo', () => {
  it('un rechazo del modelo cuenta como agente no disponible', () => {
    expect(() =>
      parseAgentResponse({ stop_reason: 'refusal', content: [] }, context),
    ).toThrow(AgentUnavailableError);
  });

  it('un JSON inválido cuenta como agente no disponible', () => {
    expect(() =>
      parseAgentResponse(
        { stop_reason: 'end_turn', content: [{ type: 'text', text: '{' }] },
        context,
      ),
    ).toThrow(AgentUnavailableError);
  });

  it('sin minutos no propone usarlos', () => {
    const reply = parseAgentResponse(
      textResponse({
        reply: 'Usa tus minutos',
        urgent: false,
        suggestion: 'use_minutes',
      }),
      context,
    );
    expect(reply.suggestion).toBe('none');
  });

  it('ante una urgencia no propone alternativas', () => {
    const reply = parseAgentResponse(
      textResponse({
        reply: 'Entendido, pauso ya.',
        urgent: true,
        suggestion: 'walk',
      }),
      context,
    );
    expect(reply).toEqual({
      reply: 'Entendido, pauso ya.',
      urgent: true,
      suggestion: 'none',
    });
  });
});

describe('conversación que recibe el modelo', () => {
  it('empieza con la pregunta fija y termina con el mensaje nuevo', () => {
    const messages = buildMessages({
      history: [
        { id: 'a', role: 'user', text: 'me aburro' },
        { id: 'b', role: 'assistant', text: '¿Caminamos?' },
      ],
      text: 'no tengo ganas',
      context,
      origin: 'settings',
    });
    expect(messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
    ]);
    expect(messages[1].content).toBe(OPENING_QUESTION);
    expect(messages[4].content).toBe('no tengo ganas');
  });

  it('pide Opus 5.5 con salida estructurada y deja el contexto fuera de los mensajes', async () => {
    let params: Record<string, unknown> = {};
    const agent = createClaudeAgent(
      fakeClient((body) => {
        params = body;
        return Promise.resolve(
          textResponse({ reply: 'Hola', urgent: false, suggestion: 'walk' }),
        );
      }),
    );
    const reply = await agent.reply({
      history: [],
      text: 'quiero ver videos',
      context,
      origin: 'home',
    });
    expect(reply.suggestion).toBe('walk');
    expect(params.model).toBe(PAUSE_CHAT_MODEL);
    expect(params.fallbacks).toBe('default');
    expect(params.output_config).toMatchObject({
      effort: 'low',
      format: { type: 'json_schema' },
    });
    expect(JSON.stringify(params.messages)).not.toContain('Instagram');
    expect(JSON.stringify(params.system)).toContain('Instagram');
  });

  it('un error de la API cuenta como agente no disponible', async () => {
    const agent = createClaudeAgent(
      fakeClient(() => Promise.reject(new Error('timeout'))),
    );
    await expect(
      agent.reply({ history: [], text: 'hola', context, origin: 'home' }),
    ).rejects.toBeInstanceOf(AgentUnavailableError);
  });
});

describe('prompt del asistente', () => {
  it('trata de tú y define las tres categorías de urgencia', () => {
    expect(SYSTEM_PROMPT).toContain('tratando a la persona de "tú"');
    expect(SYSTEM_PROMPT).toContain('Salud o seguridad');
    expect(SYSTEM_PROMPT).toContain('Personas a su cargo');
    expect(SYSTEM_PROMPT).toContain('Trabajo o estudio impostergable');
    expect(SYSTEM_PROMPT).toContain('trámites, pagos, transporte, citas');
    expect(SYSTEM_PROMPT).not.toContain('Podés');
  });

  it('no ofrece el desbloqueo de emergencia ni duraciones libres', () => {
    expect(SYSTEM_PROMPT).toContain('No menciones el desbloqueo de emergencia');
    expect(SYSTEM_PROMPT).toContain('5 o 10 minutos');
  });
});
