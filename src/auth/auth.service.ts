import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import { AuthorizationCodeStore } from './authorization-codes';
import type {
  AuthCodeResponse,
  AuthOkResponse,
  AuthSessionResponse,
} from './auth.types';
import { isValidCodeChallenge, verifyS256 } from './pkce';
import {
  assertNotPwned,
  assertStrongPassword,
} from './password-policy';
import { AuthRateLimiter } from './rate-limit';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOGIN_WINDOW_MS = 15 * 60_000;
const REGISTER_WINDOW_MS = 60 * 60_000;
export const DEFAULT_AUTH_REDIRECT_URL = 'com.saludapp://auth/callback';

export function authRedirectUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.AUTH_REDIRECT_URL?.trim() || DEFAULT_AUTH_REDIRECT_URL;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly codes: AuthorizationCodeStore,
    private readonly rateLimiter: AuthRateLimiter,
  ) {}

  async register(
    email: string,
    password: string,
    codeChallenge: string,
    codeChallengeMethod: string,
    clientKey: string,
  ): Promise<AuthCodeResponse | AuthOkResponse> {
    const credentials = this.normalizeCredentials(email, password);
    this.assertPkce(codeChallenge, codeChallengeMethod);
    this.rateLimiter.hit(`register:${clientKey}`, 5, REGISTER_WINDOW_MS);
    assertStrongPassword(credentials.password, credentials.email);
    await assertNotPwned(credentials.password);

    const auth = this.supabase.authClient();

    if (this.supabase.hasServiceRole()) {
      const created = await this.supabase.adminClient().auth.admin.createUser({
        email: credentials.email,
        password: credentials.password,
        email_confirm: true,
      });
      if (created.error) {
        if (this.isAlreadyRegistered(created.error.message)) {
          throw new ConflictException('Ese correo ya tiene una cuenta');
        }
        throw new BadRequestException(created.error.message);
      }
      const signedIn = await auth.auth.signInWithPassword({
        email: credentials.email,
        password: credentials.password,
      });
      if (signedIn.error || !signedIn.data.session || !signedIn.data.user) {
        throw new UnauthorizedException('No se pudo iniciar sesión');
      }
      return this.issueCode(signedIn.data.session, signedIn.data.user, codeChallenge);
    }

    const signedUp = await auth.auth.signUp({
      email: credentials.email,
      password: credentials.password,
      options: {
        emailRedirectTo: authRedirectUrl(),
      },
    });
    if (signedUp.error) {
      if (this.isAlreadyRegistered(signedUp.error.message)) {
        throw new ConflictException('Ese correo ya tiene una cuenta');
      }
      throw new BadRequestException(signedUp.error.message);
    }
    if (!signedUp.data.session || !signedUp.data.user) {
      return { ok: true };
    }
    return this.issueCode(signedUp.data.session, signedUp.data.user, codeChallenge);
  }

  async login(
    email: string,
    password: string,
    codeChallenge: string,
    codeChallengeMethod: string,
    clientKey: string,
  ): Promise<AuthCodeResponse> {
    const credentials = this.normalizeLogin(email, password);
    this.assertPkce(codeChallenge, codeChallengeMethod);
    this.rateLimiter.hit(`login:${clientKey}:${credentials.email}`, 8, LOGIN_WINDOW_MS);

    const { data, error } = await this.supabase.authClient().auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });
    if (error || !data.session || !data.user) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }
    return this.issueCode(data.session, data.user, codeChallenge);
  }

  exchangeCode(code: string, codeVerifier: string): AuthSessionResponse {
    const pending = this.codes.consume(code.trim());
    if (!pending) {
      throw new UnauthorizedException('Ha ocurrido un error. Intenta nuevamente.');
    }
    if (!verifyS256(codeVerifier, pending.codeChallenge)) {
      throw new UnauthorizedException('Ha ocurrido un error. Intenta nuevamente.');
    }
    return pending.session;
  }

  async refresh(refreshToken: string): Promise<AuthSessionResponse> {
    const token = refreshToken?.trim();
    if (!token) {
      throw new BadRequestException('Ha ocurrido un error. Intenta nuevamente.');
    }
    const { data, error } = await this.supabase.authClient().auth.refreshSession({
      refresh_token: token,
    });
    if (error || !data.session || !data.user) {
      throw new UnauthorizedException('Ha ocurrido un error. Intenta nuevamente.');
    }
    return this.toSession(data.session, data.user);
  }

  async logout(refreshToken: string): Promise<AuthOkResponse> {
    const token = refreshToken?.trim();
    if (!token) {
      return { ok: true };
    }
    try {
      const { data } = await this.supabase.authClient().auth.refreshSession({
        refresh_token: token,
      });
      const userId = data.user?.id;
      const accessToken = data.session?.access_token;
      if (userId && this.supabase.hasServiceRole()) {
        await this.supabase.adminClient().auth.admin.signOut(userId, 'global');
      } else if (accessToken) {
        await this.supabase.asUser(accessToken).auth.signOut();
      }
    } catch {
      // Client already discarded the session.
    }
    return { ok: true };
  }

  private issueCode(
    session: Session,
    user: User,
    codeChallenge: string,
  ): AuthCodeResponse {
    const authorizationCode = this.codes.issue(codeChallenge, this.toSession(session, user));
    return {
      authorizationCode,
      expiresIn: this.codes.ttlSeconds(),
      tokenType: 'authorization_code',
    };
  }

  private assertPkce(codeChallenge: string, codeChallengeMethod: string): void {
    const method = codeChallengeMethod?.trim().toUpperCase();
    if (method !== 'S256') {
      throw new BadRequestException('codeChallengeMethod debe ser S256');
    }
    if (!isValidCodeChallenge(codeChallenge?.trim() ?? '')) {
      throw new BadRequestException('codeChallenge PKCE inválido');
    }
  }

  private normalizeLogin(email: string, password: string) {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail)) {
      throw new BadRequestException('Indica un correo válido');
    }
    if (!password) {
      throw new BadRequestException('Indica tu contraseña');
    }
    return { email: normalizedEmail, password };
  }

  private normalizeCredentials(email: string, password: string) {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail)) {
      throw new BadRequestException('Indica un correo válido');
    }
    if (!password) {
      throw new BadRequestException('Indica tu contraseña');
    }
    return { email: normalizedEmail, password };
  }

  private toSession(session: Session, user: User): AuthSessionResponse {
    return {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      expiresIn: session.expires_in ?? 3600,
      tokenType: 'Bearer',
      user: {
        id: user.id,
        email: user.email ?? '',
      },
    };
  }

  private isAlreadyRegistered(message: string): boolean {
    const lower = message.toLowerCase();
    return (
      lower.includes('already') ||
      lower.includes('registered') ||
      lower.includes('exists')
    );
  }
}
