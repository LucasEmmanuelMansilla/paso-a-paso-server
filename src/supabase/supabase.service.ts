import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WebSocketLikeConstructor } from '@supabase/realtime-js';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import ws from 'ws';

@Injectable()
export class SupabaseService {
  constructor(private readonly config: ConfigService) {}

  authClient(): SupabaseClient {
    return this.createClient(this.anonKey());
  }

  adminClient(): SupabaseClient {
    return this.createClient(this.serviceKey() || this.anonKey());
  }

  asUser(accessToken: string): SupabaseClient {
    return createClient(this.url(), this.anonKey(), {
      ...this.clientOptions(),
      global: {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    });
  }

  hasServiceRole(): boolean {
    return Boolean(this.serviceKey());
  }

  private createClient(key: string): SupabaseClient {
    return createClient(this.url(), key, this.clientOptions());
  }

  private clientOptions() {
    return {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        // Implicit so the confirmation email returns tokens in the app deeplink.
        flowType: 'implicit',
      },
      realtime: { transport: ws as unknown as WebSocketLikeConstructor },
    };
  }

  private url(): string {
    const value = this.config.get<string>('SUPABASE_URL')?.trim();
    if (!value) {
      throw new InternalServerErrorException('Supabase no está configurado');
    }
    return value;
  }

  private anonKey(): string {
    const value = this.config.get<string>('SUPABASE_ANON_KEY')?.trim();
    if (!value) {
      throw new InternalServerErrorException('Supabase no está configurado');
    }
    return value;
  }

  private serviceKey(): string | undefined {
    const value = this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY')?.trim();
    return value || undefined;
  }
}
