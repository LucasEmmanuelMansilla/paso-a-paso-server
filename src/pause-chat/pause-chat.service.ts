import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AgentUnavailableError, type Agent } from './agent';
import type { AgentReply } from './contract';
import {
  MAX_USER_MESSAGES,
  parseDeleteRequest,
  parseOutcomeRequest,
  parseReportRequest,
  parseTurnRequest,
} from './contract';
import type { ChatStore } from './store';

export const PAUSE_CHAT_DEPS = Symbol('PAUSE_CHAT_DEPS');

export type PauseChatDeps = {
  store: ChatStore;
  agent: Agent;
  now: () => Date;
};

/** Respuesta HTTP sin depender de Express, para poder probarla directo. */
export type PauseChatResult = { status: number; body?: unknown };

const HOUR_MS = 3_600_000;

/** Turnos por hora y por instalación; con 3 mensajes por chat alcanzan para 6 chats. */
export const INSTALLATION_TURNS_PER_HOUR = 20;

/** Turnos por hora y por IP (varias personas pueden compartir una IP). */
export const IP_TURNS_PER_HOUR = 120;

/** La IP solo se usa como clave de límite y se guarda resumida, nunca en claro. */
export function ipKey(ip: string): string {
  return `ip:${createHash('sha256').update(ip).digest('hex')}`;
}

/**
 * Asistente que conversa antes de pausar el bloqueo (spec de la app,
 * docs/features/agent). Sin cuentas: la instalación se identifica con un id
 * aleatorio que genera el teléfono (RF-08).
 */
@Injectable()
export class PauseChatService {
  private readonly logger = new Logger(PauseChatService.name);

  constructor(@Inject(PAUSE_CHAT_DEPS) private readonly deps: PauseChatDeps) {}

  turn(raw: unknown, ip: string): Promise<PauseChatResult> {
    return this.guarded(async () => {
      const body = parseTurnRequest(raw);
      if (!body) {
        return { status: 400, body: { error: 'invalid_request' } };
      }
      const now = this.deps.now();
      const window = Math.floor(now.getTime() / HOUR_MS);
      const [byInstallation, byIp] = await Promise.all([
        this.deps.store.incrementRate(
          `installation:${body.installationId}`,
          window,
        ),
        this.deps.store.incrementRate(ipKey(ip), window),
      ]);
      if (
        byInstallation > INSTALLATION_TURNS_PER_HOUR ||
        byIp > IP_TURNS_PER_HOUR
      ) {
        return { status: 429, body: { error: 'rate_limited' } };
      }
      const owner = await this.deps.store.conversationOwner(
        body.conversationId,
      );
      if (owner && owner !== body.installationId) {
        return { status: 404, body: { error: 'not_found' } };
      }
      const history = owner
        ? await this.deps.store.listMessages(body.conversationId)
        : [];
      if (
        history.filter((message) => message.role === 'user').length >=
        MAX_USER_MESSAGES
      ) {
        return { status: 409, body: { error: 'conversation_closed' } };
      }
      let reply: AgentReply;
      try {
        reply = await this.deps.agent.reply({
          history,
          text: body.text,
          context: body.context,
          origin: body.origin,
        });
      } catch (error) {
        if (error instanceof AgentUnavailableError) {
          this.logger.warn(error.message);
          return { status: 503, body: { error: 'agent_unavailable' } };
        }
        throw error;
      }
      // Solo se guardan los dos mensajes; el contexto se descarta aquí (D-20).
      const { assistantMessageId } = await this.deps.store.saveTurn({
        installationId: body.installationId,
        conversationId: body.conversationId,
        userText: body.text,
        reply: reply.reply,
        now,
      });
      return {
        status: 200,
        body: {
          messageId: assistantMessageId,
          reply: reply.reply,
          urgent: reply.urgent,
          suggestion: reply.suggestion === 'none' ? null : reply.suggestion,
        },
      };
    });
  }

  outcome(raw: unknown): Promise<PauseChatResult> {
    return this.guarded(async () => {
      const body = parseOutcomeRequest(raw);
      if (!body) {
        return { status: 400, body: { error: 'invalid_request' } };
      }
      const saved = await this.deps.store.setOutcome(body);
      return saved
        ? { status: 204 }
        : { status: 404, body: { error: 'not_found' } };
    });
  }

  report(raw: unknown): Promise<PauseChatResult> {
    return this.guarded(async () => {
      const body = parseReportRequest(raw);
      if (!body) {
        return { status: 400, body: { error: 'invalid_request' } };
      }
      const reported = await this.deps.store.reportMessage({
        ...body,
        now: this.deps.now(),
      });
      return reported
        ? { status: 204 }
        : { status: 404, body: { error: 'not_found' } };
    });
  }

  deleteConversations(raw: unknown): Promise<PauseChatResult> {
    return this.guarded(async () => {
      const body = parseDeleteRequest(raw);
      if (!body) {
        return { status: 400, body: { error: 'invalid_request' } };
      }
      const deleted = await this.deps.store.deleteConversations(
        body.installationId,
      );
      return { status: 200, body: { deleted } };
    });
  }

  /** Los errores inesperados no llevan cuerpos de petición a los logs (CA-22). */
  private async guarded(
    run: () => Promise<PauseChatResult>,
  ): Promise<PauseChatResult> {
    try {
      return await run();
    } catch (error) {
      // El mensaje viene del almacenamiento o de Nest (p. ej. "pause-chat
      // incrementRate: Could not find the function ..."); nunca del cuerpo.
      this.logger.error(
        `pause-chat: error interno (${
          error instanceof Error ? `${error.name}: ${error.message}` : 'unknown'
        })`,
      );
      return { status: 500, body: { error: 'internal' } };
    }
  }
}
