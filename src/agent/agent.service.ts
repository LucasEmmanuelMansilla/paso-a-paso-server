import { BadRequestException, Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { SupabaseService } from '../supabase/supabase.service';
import {
  parseOutcome,
  type InterventionLogRow,
  type InterventionOutcome,
} from './agent.types';
import {
  INTERVENTION_MAX_TOKENS,
  INTERVENTION_MODEL,
  MAX_INTERVENTION_TURNS,
  asFiniteNumber,
  asOptionalString,
  buildInterventionSystemPrompt,
  closingFallback,
  contextFromBody,
  countUserTurns,
  extractInterventionAction,
  parseConversationHistory,
  parseTriggerType,
  shouldCloseIntervention,
  toAnthropicMessages,
  type InterventionAction,
  type InterventionTrigger,
} from './intervention-prompt';
import type {
  InterventionCompleteDto,
  InterventionRequestDto,
} from './dto/intervention-request.dto';

export type InterventionReply = {
  session_id: string;
  reply: string;
  turn: number;
  should_close: boolean;
  action?: InterventionAction;
  pause_minutes?: number;
};

@Injectable()
export class AgentService {
  private readonly client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  constructor(private readonly supabase: SupabaseService) {}

  async intervene(
    userId: string,
    accessToken: string,
    body: InterventionRequestDto,
  ): Promise<InterventionReply> {
    const triggerType = parseTriggerType(body.trigger_type);
    if (!triggerType) {
      throw new BadRequestException('trigger_type inválido');
    }

    const history = parseConversationHistory(body.conversation_history);
    const message = asOptionalString(body.message);
    const userTurns = countUserTurns(history, message);
    const shouldClose = shouldCloseIntervention(userTurns);
    const context = contextFromBody({ ...body, trigger_type: triggerType });

    const session = await this.ensureSession(
      userId,
      accessToken,
      triggerType,
      asOptionalString(body.session_id),
      Math.min(userTurns, MAX_INTERVENTION_TURNS),
    );

    if (userTurns > MAX_INTERVENTION_TURNS) {
      return {
        session_id: session.id,
        reply: closingFallback(triggerType, context.pauseAlreadyActive),
        turn: MAX_INTERVENTION_TURNS,
        should_close: true,
      };
    }

    let reply = closingFallback(triggerType, context.pauseAlreadyActive);
    let action: InterventionAction | null = null;
    let pauseMinutes: number | null = null;
    if (userTurns <= MAX_INTERVENTION_TURNS) {
      try {
        const generated = await this.generateReply(
          context,
          history,
          message,
          userTurns,
        );
        const parsed = extractInterventionAction(generated, userTurns);
        reply = parsed.reply || closingFallback(triggerType, context.pauseAlreadyActive);
        action = parsed.action;
        pauseMinutes = parsed.pauseMinutes;
      } catch (error) {
        if (shouldClose) {
          reply = closingFallback(triggerType, context.pauseAlreadyActive);
        } else {
          throw error;
        }
      }
    }

    await this.updateTurnCount(accessToken, session.id, userTurns);

    return {
      session_id: session.id,
      reply,
      turn: userTurns,
      should_close: shouldClose,
      ...(action ? { action } : {}),
      ...(pauseMinutes != null ? { pause_minutes: pauseMinutes } : {}),
    };
  }

  async complete(
    userId: string,
    accessToken: string,
    body: InterventionCompleteDto,
  ): Promise<{ ok: true; session_id: string }> {
    const outcome = parseOutcome(body.outcome);
    if (!outcome) {
      throw new BadRequestException('outcome inválido');
    }

    const sessionId = asOptionalString(body.session_id);
    const triggerType = parseTriggerType(body.trigger_type);
    const turnCount = Math.max(0, Math.round(asFiniteNumber(body.turn_count, 0)));

    if (sessionId) {
      const existing = await this.readSession(accessToken, sessionId, userId);
      if (existing) {
        await this.finishSession(
          accessToken,
          sessionId,
          outcome,
          turnCount || existing.turn_count,
        );
        return { ok: true, session_id: sessionId };
      }
    }

    if (!triggerType) {
      throw new BadRequestException('trigger_type inválido');
    }

    const created = await this.insertSession(accessToken, userId, triggerType, turnCount);
    await this.finishSession(accessToken, created.id, outcome, turnCount);
    return { ok: true, session_id: created.id };
  }

  private async generateReply(
    context: ReturnType<typeof contextFromBody>,
    history: ReturnType<typeof parseConversationHistory>,
    message: string | undefined,
    userTurns: number,
  ): Promise<string> {
    const response = await this.client.messages.create({
      model: INTERVENTION_MODEL,
      max_tokens: INTERVENTION_MAX_TOKENS,
      system: buildInterventionSystemPrompt(context, userTurns),
      messages: toAnthropicMessages(history, message),
    });
    const text = response.content
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('')
      .trim();
    return text || closingFallback(context.triggerType, context.pauseAlreadyActive);
  }

  private async ensureSession(
    userId: string,
    accessToken: string,
    triggerType: InterventionTrigger,
    sessionId: string | undefined,
    turnCount: number,
  ): Promise<InterventionLogRow> {
    if (sessionId) {
      const existing = await this.readSession(accessToken, sessionId, userId);
      if (existing) {
        return existing;
      }
    }
    return this.insertSession(accessToken, userId, triggerType, turnCount);
  }

  private async readSession(
    accessToken: string,
    sessionId: string,
    userId: string,
  ): Promise<InterventionLogRow | null> {
    const { data, error } = await this.supabase
      .asUser(accessToken)
      .from('intervention_logs')
      .select('id, user_id, trigger_type, turn_count, outcome, created_at, completed_at')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) {
      return null;
    }
    return data as InterventionLogRow;
  }

  private async insertSession(
    accessToken: string,
    userId: string,
    triggerType: InterventionTrigger,
    turnCount: number,
  ): Promise<InterventionLogRow> {
    const { data, error } = await this.supabase
      .asUser(accessToken)
      .from('intervention_logs')
      .insert({
        user_id: userId,
        trigger_type: triggerType,
        turn_count: turnCount,
      })
      .select('id, user_id, trigger_type, turn_count, outcome, created_at, completed_at')
      .single();

    if (error || !data) {
      return {
        id: crypto.randomUUID(),
        user_id: userId,
        trigger_type: triggerType,
        turn_count: turnCount,
        outcome: null,
      };
    }
    return data as InterventionLogRow;
  }

  private async updateTurnCount(
    accessToken: string,
    sessionId: string,
    turnCount: number,
  ): Promise<void> {
    await this.supabase
      .asUser(accessToken)
      .from('intervention_logs')
      .update({ turn_count: turnCount })
      .eq('id', sessionId);
  }

  private async finishSession(
    accessToken: string,
    sessionId: string,
    outcome: InterventionOutcome,
    turnCount: number,
  ): Promise<void> {
    await this.supabase
      .asUser(accessToken)
      .from('intervention_logs')
      .update({
        outcome,
        turn_count: turnCount,
        completed_at: new Date().toISOString(),
      })
      .eq('id', sessionId);
  }
}
