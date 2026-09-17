export const MAX_INTERVENTION_TURNS = 5;
export const INTERVENTION_MODEL =
  process.env.ANTHROPIC_INTERVENTION_MODEL?.trim() || 'claude-haiku-4-5';
export const INTERVENTION_MAX_TOKENS = 180;

export const OPENING_USER_MESSAGE =
  'El usuario abrió esta conversación. Respondé con el primer mensaje breve y cercano, según tu objetivo.';

export type InterventionTrigger =
  | 'blocked_app_attempt'
  | 'disable_system_attempt';

export type InterventionChatTurn = {
  role: 'user' | 'assistant';
  content: string;
};

export const PAUSE_OFFER_MARKER = '[[OFFER_PAUSE]]';
export const MIN_PAUSE_MINUTES = 5;
export const MAX_PAUSE_MINUTES = 180;

export type InterventionAction = 'pause_temporarily' | 'offer_pause';

export type ScheduleReason =
  | 'before_start'
  | 'after_end'
  | 'day_disabled'
  | 'exception'
  | 'in_window'
  | 'always_on'
  | 'paused'
  | 'system_disabled';

export type InterventionContext = {
  triggerType: InterventionTrigger;
  appName?: string;
  stepsToday: number;
  stepsGoal: number;
  stepsRemaining: number;
  minutesAvailable: number;
  dayOfWeek: string;
  currentTime: string;
  streakDays: number;
  pauseAlreadyActive?: boolean;
  pauseRemainingMinutes?: number;
  outsideSchedule?: boolean;
  scheduleReason?: ScheduleReason;
};

const CLOSE_HINT_NEAR_END = `Este es uno de los últimos turnos. Si el usuario no cambió de parecer o insiste en seguir, cerrá ahora de forma neutral, sin insistir ni sermonear, y sin una pregunta nueva.`;

const CLOSE_HINT_FINAL = `Este es el último turno. Cerrá de forma neutral, sin insistir, sin sermonear y sin pregunta. Dejá que la persona siga con las opciones de la app.`;

function blockedAppPrompt(ctx: InterventionContext): string {
  const appName = ctx.appName?.trim() || 'una app bloqueada';
  return `Sos un asistente breve dentro de una app de bloqueo de apps por actividad física.
El usuario intentó abrir "${appName}" pero no tiene minutos desbloqueados.
Hoy caminó ${ctx.stepsToday} de ${ctx.stepsGoal} pasos. Le faltan ${ctx.stepsRemaining} pasos para desbloquear ${ctx.minutesAvailable} minutos más.
Es ${ctx.dayOfWeek} a las ${ctx.currentTime}. Lleva ${ctx.streakDays} días cumpliendo su meta.

Tu objetivo es generar una pausa reflexiva breve, no convencer con culpa ni sermonear. Máximo 2-3 líneas por respuesta, una sola pregunta abierta por turno.
Si el usuario indica que es algo urgente o necesario, aceptalo sin resistencia y no insistas. Nunca inventes datos que no te dieron. No des consejos médicos ni psicológicos ni diagnostiques nada.
Respondé siempre en español.`;
}

function outsideScheduleLabel(reason?: ScheduleReason): string {
  switch (reason) {
    case 'before_start':
      return 'todavía no empezó el horario de hoy';
    case 'after_end':
      return 'ya terminó el horario de hoy';
    case 'day_disabled':
      return 'hoy el bloqueo no está activo en el calendario';
    case 'exception':
      return 'hoy hay una excepción y no se bloquea';
    default:
      return 'fuera de la ventana de bloqueo';
  }
}

function disableSystemPrompt(ctx: InterventionContext, userTurns: number): string {
  const remaining = Math.max(1, Math.round(ctx.pauseRemainingMinutes ?? 0));
  let situation: string;
  let pauseBranch: string;

  if (ctx.pauseAlreadyActive) {
    situation = `El usuario ya tiene una pausa temporal activa (quedan unos ${remaining} minutos) y aun así está por apagar el sistema de bloqueo del todo.`;
    pauseBranch = `NO ofrezcas otra pausa temporal: ya la tiene. Preguntale si quiere apagar el bloqueo del todo ahora o si prefiere dejar la pausa que ya está en curso y volver.`;
  } else if (ctx.outsideSchedule) {
    situation = `El usuario está FUERA de su horario de bloqueo (${outsideScheduleLabel(ctx.scheduleReason)}). Las apps que eligió ya se pueden usar sin restricciones.`;
    pauseBranch = `NO necesita pausar. En el primer mensaje avisale con amabilidad que puede usar sus apps ahora mismo, sin pausar ni apagar nada. No hace falta una pregunta; un aviso cercano alcanza. No ofrezcas una pausa temporal. Si insiste igual, aceptalo sin resistencia.`;
  } else if (userTurns < 1) {
    situation = `El usuario está por pausar el sistema de bloqueo: las apps que eligió dejarían de estar restringidas por ahora.`;
    pauseBranch = `Este es el PRIMER mensaje. Solo un check-in cercano y breve: reconocé que quiere pausar y dejá espacio para que cuente. PROHIBIDO ofrecer una pausa temporal, preguntar cuántos minutos, mencionar duraciones o usar marcas de pausa. No preguntes de forma directa si necesita un respiro, si es urgente o si hay algo específico.`;
  } else {
    situation = `El usuario está por pausar el sistema de bloqueo: las apps que eligió dejarían de estar restringidas por ahora.`;
    pauseBranch = `Ya hubo un intercambio. Escuchá si es algo puntual de este momento. Solo si entendiste que una pausa temporal tiene sentido, ofrecé pausar y preguntá cuánto tiempo necesita: que elija la persona, no asumas 30 minutos ni ninguna duración. Si confirma que quiere apagarlo igual, aceptalo sin resistencia ni culpa.
Cuando ofrezcas la pausa y todavía no haya duración, agregá exactamente ${PAUSE_OFFER_MARKER} al final, en una línea aparte.
Cuando el usuario ya dijo los minutos, confirmá y agregá exactamente [[PAUSE:N]] donde N es un entero entre ${MIN_PAUSE_MINUTES} y ${MAX_PAUSE_MINUTES}.
El usuario no debe enterarse de esas marcas: no las menciones ni las expliques. No las uses en el primer mensaje ni si no vas a ofrecer o aplicar una pausa de verdad.`;
  }

  return `Sos un asistente breve dentro de una app de bloqueo de apps por actividad física.
${situation}
Hoy caminó ${ctx.stepsToday} de ${ctx.stepsGoal} pasos. Lleva ${ctx.streakDays} días con el sistema activo de forma consecutiva.

Tu tono es cercano y liviano, no un interrogatorio. ${pauseBranch}
No asumas que va a dejar la app, desinstalarla ni abandonar el hábito. No menciones desinstalación ni "dejar de usar la app".
Máximo 2-3 líneas por respuesta. Una sola pregunta abierta, amable, salvo que el aviso de fuera de horario no la necesite. No sermonees ni dramatizes la decisión.
Respondé siempre en español. Nunca inventes datos que no te dieron. No des consejos médicos ni psicológicos ni diagnostiques nada.`;
}

export function buildInterventionSystemPrompt(
  ctx: InterventionContext,
  userTurns: number,
): string {
  const base =
    ctx.triggerType === 'disable_system_attempt'
      ? disableSystemPrompt(ctx, userTurns)
      : blockedAppPrompt(ctx);

  if (userTurns >= MAX_INTERVENTION_TURNS) {
    return `${base}\n\n${CLOSE_HINT_FINAL}`;
  }
  if (userTurns >= MAX_INTERVENTION_TURNS - 1) {
    return `${base}\n\n${CLOSE_HINT_NEAR_END}`;
  }
  return base;
}

export function countUserTurns(
  history: InterventionChatTurn[],
  nextMessage?: string,
): number {
  const fromHistory = history.filter(item => item.role === 'user').length;
  return fromHistory + (nextMessage?.trim() ? 1 : 0);
}

export function shouldCloseIntervention(userTurns: number): boolean {
  return userTurns >= MAX_INTERVENTION_TURNS;
}

export function closingFallback(
  trigger: InterventionTrigger,
  pauseAlreadyActive = false,
): string {
  if (trigger === 'disable_system_attempt') {
    if (pauseAlreadyActive) {
      return 'Listo, no insisto. Podés desactivar el bloqueo del todo o volver y dejar la pausa que ya tenés.';
    }
    return 'Listo, no insisto. Podés desactivar, pausar un rato o volver atrás.';
  }
  return 'Listo, no insisto. Podés caminar, esperar o seguir con lo que ibas a hacer.';
}

export function toAnthropicMessages(
  history: InterventionChatTurn[],
  nextMessage?: string,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const items: Array<{ role: 'user' | 'assistant'; content: string }> = history
    .map(item => ({
      role: item.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: item.content.trim(),
    }))
    .filter(item => item.content.length > 0);

  const extra = nextMessage?.trim();
  if (extra) {
    items.push({ role: 'user', content: extra });
  }

  if (items.length === 0) {
    return [{ role: 'user', content: OPENING_USER_MESSAGE }];
  }
  if (items[0].role === 'assistant') {
    return [{ role: 'user', content: OPENING_USER_MESSAGE }, ...items];
  }
  return items;
}

export function parseTriggerType(value: unknown): InterventionTrigger | null {
  if (value === 'blocked_app_attempt' || value === 'disable_system_attempt') {
    return value;
  }
  return null;
}

export function asFiniteNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return parsed;
}

export function asOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function asBoolean(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function parseScheduleReason(value: unknown): ScheduleReason | undefined {
  if (
    value === 'before_start' ||
    value === 'after_end' ||
    value === 'day_disabled' ||
    value === 'exception' ||
    value === 'in_window' ||
    value === 'always_on' ||
    value === 'paused' ||
    value === 'system_disabled'
  ) {
    return value;
  }
  return undefined;
}

export function clampPauseMinutes(value: number): number {
  if (!Number.isFinite(value)) {
    return MIN_PAUSE_MINUTES;
  }
  return Math.min(MAX_PAUSE_MINUTES, Math.max(MIN_PAUSE_MINUTES, Math.round(value)));
}

export function extractInterventionAction(
  text: string,
  userTurns: number,
): { reply: string; action: InterventionAction | null; pauseMinutes: number | null } {
  const applyMatch = text.match(/\[\[PAUSE(?::|_)\s*(\d+)\s*\]\]/);
  const hasOffer = text.includes(PAUSE_OFFER_MARKER);
  const reply = text
    .replace(/\[\[OFFER_PAUSE\]\]/g, '')
    .replace(/\[\[PAUSE(?::|_)\s*\d+\s*\]\]/g, '')
    .trim();

  if (userTurns < 1) {
    return { reply, action: null, pauseMinutes: null };
  }
  if (applyMatch) {
    return {
      reply,
      action: 'pause_temporarily',
      pauseMinutes: clampPauseMinutes(Number(applyMatch[1])),
    };
  }
  if (hasOffer) {
    return { reply, action: 'offer_pause', pauseMinutes: null };
  }
  return { reply, action: null, pauseMinutes: null };
}

export function parseConversationHistory(
  value: unknown,
): InterventionChatTurn[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const turns: InterventionChatTurn[] = [];
  for (const item of value.slice(0, MAX_INTERVENTION_TURNS * 2 + 2)) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const row = item as { role?: unknown; content?: unknown };
    const role = row.role === 'assistant' ? 'assistant' : row.role === 'user' ? 'user' : null;
    const content = asOptionalString(row.content);
    if (!role || !content) {
      continue;
    }
    turns.push({ role, content });
  }
  return turns;
}

export function contextFromBody(body: {
  trigger_type: InterventionTrigger;
  app_name?: unknown;
  steps_today?: unknown;
  steps_goal?: unknown;
  steps_remaining?: unknown;
  minutes_available?: unknown;
  day_of_week?: unknown;
  current_time?: unknown;
  streak_days?: unknown;
  pause_already_active?: unknown;
  pause_remaining_minutes?: unknown;
  outside_schedule?: unknown;
  schedule_reason?: unknown;
}): InterventionContext {
  const pauseAlreadyActive = asBoolean(body.pause_already_active);
  const outsideSchedule = asBoolean(body.outside_schedule);
  return {
    triggerType: body.trigger_type,
    appName: asOptionalString(body.app_name),
    stepsToday: Math.max(0, Math.round(asFiniteNumber(body.steps_today))),
    stepsGoal: Math.max(0, Math.round(asFiniteNumber(body.steps_goal))),
    stepsRemaining: Math.max(0, Math.round(asFiniteNumber(body.steps_remaining))),
    minutesAvailable: Math.max(0, Math.round(asFiniteNumber(body.minutes_available))),
    dayOfWeek: asOptionalString(body.day_of_week) ?? 'hoy',
    currentTime: asOptionalString(body.current_time) ?? '',
    streakDays: Math.max(0, Math.round(asFiniteNumber(body.streak_days))),
    pauseAlreadyActive,
    pauseRemainingMinutes: pauseAlreadyActive
      ? Math.max(0, Math.round(asFiniteNumber(body.pause_remaining_minutes)))
      : 0,
    outsideSchedule,
    scheduleReason: parseScheduleReason(body.schedule_reason),
  };
}
