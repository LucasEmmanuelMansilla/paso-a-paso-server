import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ActivityModule } from './activity/activity.module';
import { AgentModule } from './agent/agent.module';
import { AuthModule } from './auth/auth.module';
import { StreamingModule } from './streaming/streaming.module';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    SupabaseModule,
    AuthModule,
    ActivityModule,
    StreamingModule,
    AgentModule,
  ],
})
export class AppModule {}
