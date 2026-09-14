import { buildSystemPrompt, SYSTEM_PROMPT_RULES } from './system-prompt';

describe('buildSystemPrompt', () => {
  it('prioriza responder solo al mensaje y no adelantar datos', () => {
    const prompt = buildSystemPrompt();
    expect(prompt).toBe(SYSTEM_PROMPT_RULES);
    expect(prompt).toContain('responde ÚNICAMENTE a lo que dice el mensaje');
    expect(prompt).toContain('No menciones pasos, créditos, metas ni ningún número');
    expect(prompt).toContain('di únicamente que no entendiste');
    expect(prompt).toContain('NO está relacionado con el uso de la aplicación');
  });

  it('añade el contexto etiquetado para usarlo solo si lo piden', () => {
    const prompt = buildSystemPrompt({
      steps: 1200,
      dailyGoal: 8000,
      weeklySteps: [1, 2, 3],
      balanceMs: 120_000,
    });
    expect(prompt.startsWith(SYSTEM_PROMPT_RULES)).toBe(true);
    expect(prompt).toContain(
      'Datos del usuario (úsalos SOLO si el mensaje los pide de forma explícita)',
    );
    expect(prompt).toContain('- Pasos de hoy: 1200');
    expect(prompt).toContain('- Saldo: 2 min');
  });
});
