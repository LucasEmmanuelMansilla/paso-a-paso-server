import { Module } from '@nestjs/common';
import { AuthorizationCodeStore } from './authorization-codes';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AuthRateLimiter } from './rate-limit';

@Module({
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, AuthorizationCodeStore, AuthRateLimiter],
  exports: [AuthService, AuthGuard],
})
export class AuthModule {}
