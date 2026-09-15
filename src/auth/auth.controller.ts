import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import type {
  AuthCredentials,
  AuthLogoutBody,
  AuthRefreshBody,
  AuthTokenBody,
} from './auth.types';

type RequestLike = {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
};

function clientKey(request: RequestLike): string {
  const forwarded = request.headers?.['x-forwarded-for'];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (value?.split(',')[0] ?? request.ip ?? 'unknown').trim();
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @HttpCode(HttpStatus.OK)
  register(@Body() body: AuthCredentials, @Req() request: RequestLike) {
    return this.authService.register(
      body.email ?? '',
      body.password ?? '',
      body.codeChallenge ?? '',
      body.codeChallengeMethod ?? '',
      clientKey(request),
    );
  }

  @Post('login')
  login(@Body() body: AuthCredentials, @Req() request: RequestLike) {
    return this.authService.login(
      body.email ?? '',
      body.password ?? '',
      body.codeChallenge ?? '',
      body.codeChallengeMethod ?? '',
      clientKey(request),
    );
  }

  @Post('token')
  token(@Body() body: AuthTokenBody) {
    const grant = body.grantType?.trim();
    if (grant === 'authorization_code') {
      return this.authService.exchangeCode(body.code ?? '', body.codeVerifier ?? '');
    }
    if (grant === 'refresh_token') {
      return this.authService.refresh(body.refreshToken ?? '');
    }
    throw new BadRequestException('grantType no soportado');
  }

  @Post('refresh')
  refresh(@Body() body: AuthRefreshBody) {
    return this.authService.refresh(body.refreshToken ?? '');
  }

  @Post('logout')
  logout(@Body() body: AuthLogoutBody) {
    return this.authService.logout(body.refreshToken ?? '');
  }
}
