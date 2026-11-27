import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WebSocketLikeConstructor } from '@supabase/realtime-js';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import ws from 'ws';

/**
 * Acceso a Supabase con la service role. El servidor no tiene cuentas: solo
 * lo usa el asistente de pausa, cuyas tablas no se exponen a `anon` ni a
 * `authenticated`.
 */
@Injectable()
export class SupabaseService {
  private client: SupabaseClient | null = null;

  constructor(private readonly config: ConfigService) {}

  adminClient(): SupabaseClient {
    this.client ??= createClient(this.url(), this.serviceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { transport: ws as unknown as WebSocketLikeConstructor },
    });
    return this.client;
  }

  hasServiceRole(): boolean {
    return Boolean(this.read('SUPABASE_SERVICE_ROLE_KEY'));
  }

  private url(): string {
    const value = this.read('SUPABASE_URL');
    if (!value) {
      throw new InternalServerErrorException('Falta SUPABASE_URL');
    }
    return value;
  }

  private serviceKey(): string {
    const value = this.read('SUPABASE_SERVICE_ROLE_KEY');
    if (!value) {
      throw new InternalServerErrorException('Falta SUPABASE_SERVICE_ROLE_KEY');
    }
    return value;
  }

  private read(name: string): string | undefined {
    return this.config.get<string>(name)?.trim() || undefined;
  }
}
