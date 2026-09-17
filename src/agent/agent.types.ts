import type { InterventionTrigger } from './intervention-prompt';

export const INTERVENTION_OUTCOMES = [
  'skipped',
  'walked',
  'waited',
  'disabled_anyway',
  'opened_app_anyway',
  'paused_temporarily',
  'dismissed',
] as const;

export type InterventionOutcome = (typeof INTERVENTION_OUTCOMES)[number];

export type InterventionLogRow = {
  id: string;
  user_id: string;
  trigger_type: InterventionTrigger;
  turn_count: number;
  outcome: InterventionOutcome | null;
  created_at?: string;
  completed_at?: string | null;
};

export function parseOutcome(value: unknown): InterventionOutcome | null {
  if (typeof value !== 'string') {
    return null;
  }
  return (INTERVENTION_OUTCOMES as readonly string[]).includes(value)
    ? (value as InterventionOutcome)
    : null;
}
