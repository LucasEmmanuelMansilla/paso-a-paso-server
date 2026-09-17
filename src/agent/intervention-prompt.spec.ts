import {
  OPENING_USER_MESSAGE,
  buildInterventionSystemPrompt,
  closingFallback,
  contextFromBody,
  countUserTurns,
  extractInterventionAction,
  clampPauseMinutes,
  parseConversationHistory,
  parseTriggerType,
  shouldCloseIntervention,
  toAnthropicMessages,
} from './intervention-prompt';

describe('intervention-prompt', () => {
  const context = {
    triggerType: 'blocked_app_attempt' as const,
    appName: 'Instagram',
    stepsToday: 1200,
    stepsGoal: 8000,
    stepsRemaining: 40,
    minutesAvailable: 0,
    dayOfWeek: 'martes',
    currentTime: '16:32',
    streakDays: 4,
  };

  it('inyecta los datos del disparo de app bloqueada', () => {
    const prompt = buildInterventionSystemPrompt(context, 1);
    expect(prompt).toContain('Instagram');
    expect(prompt).toContain('1200 de 8000');
    expect(prompt).toContain('40');
    expect(prompt).toContain('martes');
    expect(prompt).toContain('16:32');
    expect(prompt).toContain('4 días');
    expect(prompt).toContain('Máximo 2-3 líneas');
    expect(prompt).not.toContain('último turno');
  });

  it('usa el prompt de pausar el sistema sin inferir abandono', () => {
    const prompt = buildInterventionSystemPrompt(
      { ...context, triggerType: 'disable_system_attempt' },
      1,
    );
    expect(prompt).toContain('pausar el sistema de bloqueo');
    expect(prompt).toContain('pausa temporal');
    expect(prompt).toContain('[[OFFER_PAUSE]]');
    expect(prompt).toContain('[[PAUSE:N]]');
    expect(prompt).toContain('no asumas 30 minutos');
    expect(prompt).not.toContain('Instagram');
    expect(prompt).toContain('No menciones desinstalación');
    expect(prompt).toContain('No asumas que va a dejar la app');
    expect(prompt).not.toContain('DESACTIVAR COMPLETAMENTE');
  });

  it('no ofrece una pausa en el primer mensaje', () => {
    const prompt = buildInterventionSystemPrompt(
      { ...context, triggerType: 'disable_system_attempt' },
      0,
    );
    expect(prompt).toContain('PRIMER mensaje');
    expect(prompt).toContain('PROHIBIDO ofrecer una pausa temporal');
    expect(prompt).not.toContain('[[OFFER_PAUSE]]');
    expect(prompt).not.toContain('[[PAUSE:N]]');
  });

  it('avisa que no hace falta pausar si está fuera de horario', () => {
    const prompt = buildInterventionSystemPrompt(
      {
        ...context,
        triggerType: 'disable_system_attempt',
        outsideSchedule: true,
        scheduleReason: 'after_end',
      },
      0,
    );
    expect(prompt).toContain('FUERA de su horario');
    expect(prompt).toContain('ya terminó el horario de hoy');
    expect(prompt).toContain('NO necesita pausar');
    expect(prompt).toContain('puede usar sus apps ahora mismo');
    expect(prompt).not.toContain('[[PAUSE_30]]');
    expect(prompt).not.toContain('[[OFFER_PAUSE]]');
    expect(prompt).not.toContain('[[PAUSE:N]]');
  });

  it('no ofrece otra pausa de media hora si ya hay una activa', () => {
    const prompt = buildInterventionSystemPrompt(
      {
        ...context,
        triggerType: 'disable_system_attempt',
        pauseAlreadyActive: true,
        pauseRemainingMinutes: 18,
      },
      1,
    );
    expect(prompt).toContain('pausa temporal activa');
    expect(prompt).toContain('18 minutos');
    expect(prompt).toContain('NO ofrezcas otra pausa temporal');
    expect(prompt).not.toContain('preguntá cuánto tiempo necesita');
  });

  it('pide cierre neutro en el último turno', () => {
    const prompt = buildInterventionSystemPrompt(context, 5);
    expect(prompt).toContain('último turno');
    expect(shouldCloseIntervention(5)).toBe(true);
    expect(shouldCloseIntervention(4)).toBe(false);
  });

  it('cuenta solo los turnos del usuario de esta sesión', () => {
    expect(countUserTurns([], undefined)).toBe(0);
    expect(countUserTurns([], 'hola')).toBe(1);
    expect(
      countUserTurns(
        [
          { role: 'assistant', content: '¿Qué pasó?' },
          { role: 'user', content: 'quiero entrar' },
          { role: 'assistant', content: '¿Es urgente?' },
        ],
        'sí',
      ),
    ).toBe(2);
  });

  it('antepone un mensaje sintético si el historial empieza por el asistente', () => {
    const messages = toAnthropicMessages(
      [{ role: 'assistant', content: '¿Qué te empujó a abrirla?' }],
      'es urgente',
    );
    expect(messages[0]).toEqual({
      role: 'user',
      content: OPENING_USER_MESSAGE,
    });
    expect(messages[1].role).toBe('assistant');
    expect(messages[2]).toEqual({ role: 'user', content: 'es urgente' });
  });

  it('usa el mensaje de apertura si la sesión está vacía', () => {
    expect(toAnthropicMessages([], undefined)).toEqual([
      { role: 'user', content: OPENING_USER_MESSAGE },
    ]);
  });

  it('parsea historial y trigger con validación mínima', () => {
    expect(parseTriggerType('blocked_app_attempt')).toBe('blocked_app_attempt');
    expect(parseTriggerType('otro')).toBeNull();
    expect(
      parseConversationHistory([
        { role: 'user', content: 'hola' },
        { role: 'system', content: 'ignorar' },
        { role: 'assistant', content: '  ' },
      ]),
    ).toEqual([{ role: 'user', content: 'hola' }]);
  });

  it('devuelve un cierre neutro por tipo de disparo', () => {
    expect(closingFallback('blocked_app_attempt')).toContain('caminar');
    expect(closingFallback('disable_system_attempt')).toContain('pausar un rato');
    expect(closingFallback('disable_system_attempt', true)).not.toContain('pausar un rato');
    expect(closingFallback('disable_system_attempt', true)).toContain('pausa que ya tenés');
  });

  it('lee si ya hay una pausa activa en el body', () => {
    expect(
      contextFromBody({
        trigger_type: 'disable_system_attempt',
        pause_already_active: true,
        pause_remaining_minutes: 18,
      }).pauseAlreadyActive,
    ).toBe(true);
    expect(
      contextFromBody({
        trigger_type: 'disable_system_attempt',
        pause_already_active: true,
        pause_remaining_minutes: 18,
      }).pauseRemainingMinutes,
    ).toBe(18);
    expect(
      contextFromBody({ trigger_type: 'disable_system_attempt' }).pauseAlreadyActive,
    ).toBe(false);
  });

  it('lee si el usuario está fuera de horario', () => {
    expect(
      contextFromBody({
        trigger_type: 'disable_system_attempt',
        outside_schedule: true,
        schedule_reason: 'before_start',
      }).outsideSchedule,
    ).toBe(true);
    expect(
      contextFromBody({
        trigger_type: 'disable_system_attempt',
        outside_schedule: true,
        schedule_reason: 'before_start',
      }).scheduleReason,
    ).toBe('before_start');
  });

  it('extrae una pausa con la duración que eligió el usuario', () => {
    const parsed = extractInterventionAction(
      'Dale, te lo pauso 20 minutos.\n[[PAUSE:20]]',
      1,
    );
    expect(parsed.reply).toBe('Dale, te lo pauso 20 minutos.');
    expect(parsed.action).toBe('pause_temporarily');
    expect(parsed.pauseMinutes).toBe(20);
    expect(
      extractInterventionAction('Dale, te lo pauso 20 minutos.\n[[PAUSE:20]]', 0).action,
    ).toBeNull();
  });

  it('detecta cuando hay que mostrar la elección de minutos', () => {
    const parsed = extractInterventionAction(
      'Si es solo un rato, ¿cuánto tiempo te vendría bien?\n[[OFFER_PAUSE]]',
      1,
    );
    expect(parsed.action).toBe('offer_pause');
    expect(parsed.pauseMinutes).toBeNull();
    expect(parsed.reply).not.toContain('OFFER_PAUSE');
  });

  it('acota los minutos de pausa a un rango razonable', () => {
    expect(clampPauseMinutes(1)).toBe(5);
    expect(clampPauseMinutes(20)).toBe(20);
    expect(clampPauseMinutes(999)).toBe(180);
    expect(
      extractInterventionAction('Listo.\n[[PAUSE:3]]', 1).pauseMinutes,
    ).toBe(5);
  });
});
