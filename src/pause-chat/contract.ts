/**
 * Contrato del asistente que conversa antes de pausar el bloqueo.
 * Spec: paso-a-paso/docs/features/agent/SPEC.md (RF-01 a RF-16).
 */

/** Mensajes de la persona por conversación; tras el tercero el chat se cierra (D-04, P-04). */
export const MAX_USER_MESSAGES = 3;

/** Longitud máxima de un mensaje de la persona (P-07). */
export const MAX_MESSAGE_CHARS = 500;

/** Longitud máxima de una respuesta del agente que se muestra y se guarda. */
export const MAX_REPLY_CHARS = 800;

/**
 * Primera pregunta, que la app muestra sin llamar al servicio. Debe coincidir
 * con `pauseChat.opening` en `src/i18n/locales/es.ts` de la app.
 */
export const OPENING_QUESTION = '¿Qué te lleva a querer pausar el bloqueo?';

export type Origin = 'home' | 'settings';

/** Contexto de RF-10. Se usa para responder y no se guarda (D-20). */
export type TurnContext = {
  balanceMinutes: number;
  stepsToday: number;
  stepsForNextMinutes: number;
  blockedApps: string[];
  schedule: string;
};

/**
 * Un turno. La app manda solo el mensaje nuevo: el historial sale de lo
 * guardado, así no puede inventar respuestas del agente ni saltarse el tope.
 */
export type TurnRequest = {
  installationId: string;
  conversationId: string;
  origin: Origin;
  text: string;
  context: TurnContext;
};

export const SUGGESTIONS = [
  'use_minutes',
  'walk',
  'short_pause',
  'none',
] as const;
export type Suggestion = (typeof SUGGESTIONS)[number];

export type AgentReply = {
  reply: string;
  urgent: boolean;
  suggestion: Suggestion;
};

export const OUTCOMES = [
  'urgent',
  'pause_anyway',
  'alternative_minutes',
  'alternative_walk',
  'short_pause_5',
  'short_pause_10',
] as const;
export type Outcome = (typeof OUTCOMES)[number];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Plain = Record<string, unknown>;

function isPlain(value: unknown): value is Plain {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Exactamente estas claves: ni una más (CA-12), ni una menos. */
function hasExactKeys(value: Plain, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => key in value);
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isCount(value: unknown, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= max
  );
}

function parseContext(raw: unknown): TurnContext | null {
  if (
    !isPlain(raw) ||
    !hasExactKeys(raw, [
      'balanceMinutes',
      'stepsToday',
      'stepsForNextMinutes',
      'blockedApps',
      'schedule',
    ])
  ) {
    return null;
  }
  const apps = raw.blockedApps;
  if (
    !isCount(raw.balanceMinutes, 100_000) ||
    !isCount(raw.stepsToday, 1_000_000) ||
    !isCount(raw.stepsForNextMinutes, 1_000_000) ||
    !Array.isArray(apps) ||
    apps.length > 50 ||
    !apps.every(
      (app) => typeof app === 'string' && app.length > 0 && app.length <= 80,
    ) ||
    typeof raw.schedule !== 'string' ||
    raw.schedule.length > 300
  ) {
    return null;
  }
  return {
    balanceMinutes: raw.balanceMinutes,
    stepsToday: raw.stepsToday,
    stepsForNextMinutes: raw.stepsForNextMinutes,
    blockedApps: apps as string[],
    schedule: raw.schedule,
  };
}

export function parseTurnRequest(raw: unknown): TurnRequest | null {
  if (
    !isPlain(raw) ||
    !hasExactKeys(raw, [
      'installationId',
      'conversationId',
      'origin',
      'text',
      'context',
    ])
  ) {
    return null;
  }
  const text = typeof raw.text === 'string' ? raw.text.trim() : '';
  const context = parseContext(raw.context);
  if (
    !isUuid(raw.installationId) ||
    !isUuid(raw.conversationId) ||
    (raw.origin !== 'home' && raw.origin !== 'settings') ||
    text.length === 0 ||
    text.length > MAX_MESSAGE_CHARS ||
    !context
  ) {
    return null;
  }
  return {
    installationId: raw.installationId,
    conversationId: raw.conversationId,
    origin: raw.origin,
    text,
    context,
  };
}

export function parseOutcomeRequest(
  raw: unknown,
): { installationId: string; conversationId: string; outcome: Outcome } | null {
  if (
    !isPlain(raw) ||
    !hasExactKeys(raw, ['installationId', 'conversationId', 'outcome']) ||
    !isUuid(raw.installationId) ||
    !isUuid(raw.conversationId) ||
    !OUTCOMES.includes(raw.outcome as Outcome)
  ) {
    return null;
  }
  return {
    installationId: raw.installationId,
    conversationId: raw.conversationId,
    outcome: raw.outcome as Outcome,
  };
}

export function parseReportRequest(
  raw: unknown,
): { installationId: string; messageId: string } | null {
  if (
    !isPlain(raw) ||
    !hasExactKeys(raw, ['installationId', 'messageId']) ||
    !isUuid(raw.installationId) ||
    !isUuid(raw.messageId)
  ) {
    return null;
  }
  return { installationId: raw.installationId, messageId: raw.messageId };
}

export function parseDeleteRequest(
  raw: unknown,
): { installationId: string } | null {
  if (
    !isPlain(raw) ||
    !hasExactKeys(raw, ['installationId']) ||
    !isUuid(raw.installationId)
  ) {
    return null;
  }
  return { installationId: raw.installationId };
}

/** Valida la salida estructurada del modelo. */
export function parseAgentReply(raw: unknown): AgentReply | null {
  if (
    !isPlain(raw) ||
    !hasExactKeys(raw, ['reply', 'urgent', 'suggestion']) ||
    typeof raw.reply !== 'string' ||
    typeof raw.urgent !== 'boolean' ||
    !SUGGESTIONS.includes(raw.suggestion as Suggestion)
  ) {
    return null;
  }
  return {
    reply: raw.reply,
    urgent: raw.urgent,
    suggestion: raw.suggestion as Suggestion,
  };
}
