import type Anthropic from '@anthropic-ai/sdk';
import {
  MAX_REPLY_CHARS,
  OPENING_QUESTION,
  parseAgentReply,
  type AgentReply,
  type Origin,
  type TurnContext,
} from './contract';
import { contextPrompt, SYSTEM_PROMPT } from './prompt';
import type { StoredMessage } from './store';

/** Modelo elegido en el plan (P-01). */
export const PAUSE_CHAT_MODEL = 'claude-opus-5-5';

/** El agente no pudo responder: la app ofrece pausar tras confirmar (RF-05). */
export class AgentUnavailableError extends Error {
  constructor(reason: string, options?: { cause?: unknown }) {
    super(`Agente no disponible: ${reason}`, options);
    this.name = 'AgentUnavailableError';
  }
}

export type AgentInput = {
  history: StoredMessage[];
  text: string;
  context: TurnContext;
  origin: Origin;
};

export type Agent = {
  reply(input: AgentInput): Promise<AgentReply>;
};

const REPLY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    urgent: { type: 'boolean' },
    suggestion: {
      type: 'string',
      enum: ['use_minutes', 'walk', 'short_pause', 'none'],
    },
  },
  required: ['reply', 'urgent', 'suggestion'],
  additionalProperties: false,
};

/** Conversación para el modelo: apertura fija, lo guardado y el mensaje nuevo. */
export function buildMessages(
  input: AgentInput,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return [
    {
      role: 'user',
      content:
        input.origin === 'home'
          ? '(Toqué Pausar en la pantalla Inicio.)'
          : '(Apagué el bloqueo en Ajustes.)',
    },
    { role: 'assistant', content: OPENING_QUESTION },
    ...input.history.map((message) => ({
      role: message.role,
      content: message.text,
    })),
    { role: 'user', content: input.text },
  ];
}

type ResponseLike = {
  stop_reason: string | null;
  content: Array<{ type: string; text?: string }>;
};

/** Valida la respuesta del modelo; cualquier forma inesperada cuenta como no disponible. */
export function parseAgentResponse(
  response: ResponseLike,
  context: TurnContext,
): AgentReply {
  if (response.stop_reason === 'refusal') {
    throw new AgentUnavailableError('refusal');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new AgentUnavailableError('max_tokens');
  }
  const text = response.content.find((block) => block.type === 'text')?.text;
  if (!text) {
    throw new AgentUnavailableError('sin texto');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new AgentUnavailableError('JSON inválido', { cause: error });
  }
  const parsed = parseAgentReply(raw);
  if (!parsed) {
    throw new AgentUnavailableError('respuesta con forma inesperada');
  }
  const reply = parsed.reply.trim().slice(0, MAX_REPLY_CHARS);
  if (!reply) {
    throw new AgentUnavailableError('respuesta vacía');
  }
  // Sin minutos no se propone usarlos (CA-14), diga lo que diga el modelo.
  const suggestion =
    parsed.urgent ||
    (parsed.suggestion === 'use_minutes' && context.balanceMinutes === 0)
      ? 'none'
      : parsed.suggestion;
  return { reply, urgent: parsed.urgent, suggestion };
}

export function createClaudeAgent(client: Anthropic): Agent {
  return {
    async reply(input) {
      let response: ResponseLike;
      try {
        response = await client.beta.messages.create({
          model: PAUSE_CHAT_MODEL,
          max_tokens: 2048,
          betas: ['server-side-fallback-2026-07-01'],
          // Si el modelo rechaza por sus filtros, la misma llamada sigue con el respaldo.
          fallbacks: 'default',
          output_config: {
            effort: 'low',
            format: { type: 'json_schema', schema: REPLY_JSON_SCHEMA },
          },
          system: [
            {
              type: 'text',
              text: SYSTEM_PROMPT,
              cache_control: { type: 'ephemeral' },
            },
            { type: 'text', text: contextPrompt(input.context, input.origin) },
          ],
          messages: buildMessages(input),
        });
      } catch (error) {
        throw new AgentUnavailableError('error de la API', { cause: error });
      }
      return parseAgentResponse(response, input.context);
    },
  };
}
