import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import type { StreamingActivityContext } from './dto/streaming-request.dto';

function minutesFromMs(ms: number | undefined): number {
  if (ms == null) {
    return 0;
  }
  return Math.round(ms / 60_000);
}

function buildSystemPrompt(context?: StreamingActivityContext): string {
  const lines = [
    'Eres el asistente de movimiento de Paso. Responde en español, breve y útil.',
    'Habla de pasos, estadísticas del día e ideas para complementar el movimiento (caminar un poco más, usar escaleras o estirar).',
    'No inventes datos que no estén en el contexto. Si falta un dato, dilo con claridad.',
  ];

  if (!context) {
    return lines.join(' ');
  }

  const weekly = Array.isArray(context.weeklySteps)
    ? context.weeklySteps.join(', ')
    : 'sin datos';

  lines.push(
    [
      'Contexto del usuario:',
      `- Pasos de hoy: ${context.steps ?? 0}`,
      `- Meta diaria: ${context.dailyGoal ?? 0}`,
      `- Distancia: ${context.distanceMeters ?? 0} m`,
      `- Minutos activos: ${context.activeMinutes ?? 0}`,
      `- Calorías estimadas: ${context.calories ?? 0}`,
      `- Racha: ${context.streakDays ?? 0} días`,
      `- Pasos de la semana: ${weekly}`,
      `- Créditos generados hoy: ${minutesFromMs(context.generatedTodayMs)} min`,
      `- Créditos usados hoy: ${minutesFromMs(context.consumedTodayMs)} min`,
      `- Saldo: ${minutesFromMs(context.balanceMs)} min`,
    ].join('\n'),
  );

  return lines.join('\n');
}

@Injectable()
export class StreamingService {
  private readonly client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  async *streamText(message: string, context?: StreamingActivityContext) {
    const stream = this.client.messages.stream({
      model: 'claude-sonnet-5',
      max_tokens: 500,
      system: buildSystemPrompt(context),
      messages: [
        {
          role: 'user',
          content: message,
        },
      ],
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield event.delta.text;
      }
    }
  }
}
