import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PauseChatModule } from './pause-chat/pause-chat.module';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    SupabaseModule,
    PauseChatModule,
  ],
})
export class AppModule {}
