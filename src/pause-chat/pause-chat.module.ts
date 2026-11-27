import { Logger, Module } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { SupabaseService } from '../supabase/supabase.service';
import { createClaudeAgent } from './agent';
import { PauseChatController } from './pause-chat.controller';
import {
  PAUSE_CHAT_DEPS,
  PauseChatService,
  type PauseChatDeps,
} from './pause-chat.service';
import { createSupabaseStore } from './supabase-store';

@Module({
  controllers: [PauseChatController],
  providers: [
    {
      provide: PAUSE_CHAT_DEPS,
      inject: [SupabaseService],
      useFactory: (supabase: SupabaseService): PauseChatDeps => {
        if (!supabase.hasServiceRole()) {
          // Sin service role las tablas no son accesibles: cada turno devolverá 500.
          new Logger('PauseChatModule').warn(
            'Falta SUPABASE_SERVICE_ROLE_KEY: el asistente de pausa no podrá guardar.',
          );
        }
        return {
          store: createSupabaseStore(() => supabase.adminClient()),
          // La app espera 15 s; el SDK corta antes y no reintenta, para no pasarse.
          agent: createClaudeAgent(
            new Anthropic({
              apiKey: process.env.ANTHROPIC_API_KEY,
              timeout: 12_000,
              maxRetries: 0,
            }),
          ),
          now: () => new Date(),
        };
      },
    },
    PauseChatService,
  ],
})
export class PauseChatModule {}
