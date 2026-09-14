import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';
import type { AuthSessionResponse } from './auth.types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 6;

@Injectable()
export class AuthService {
  constructor(private readonly supabase: SupabaseService) {}

  async register(email: string, password: string): Promise<AuthSessionResponse> {
    const credentials = this.normalizeCredentials(email, password);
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
      return this.toSession(signedIn.data.session, signedIn.data.user);
    }

    const signedUp = await auth.auth.signUp({
      email: credentials.email,
      password: credentials.password,
    });
    if (signedUp.error) {
      if (this.isAlreadyRegistered(signedUp.error.message)) {
        throw new ConflictException('Ese correo ya tiene una cuenta');
      }
      throw new BadRequestException(signedUp.error.message);
    }
    if (!signedUp.data.session || !signedUp.data.user) {
      throw new BadRequestException(
        'Revisa tu correo para confirmar la cuenta antes de entrar',
      );
    }
    return this.toSession(signedUp.data.session, signedUp.data.user);
  }

  async login(email: string, password: string): Promise<AuthSessionResponse> {
    const credentials = this.normalizeCredentials(email, password);
    const { data, error } = await this.supabase.authClient().auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });
    if (error || !data.session || !data.user) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }
    return this.toSession(data.session, data.user);
  }

  async refresh(refreshToken: string): Promise<AuthSessionResponse> {
    const token = refreshToken?.trim();
    if (!token) {
      throw new BadRequestException('refreshToken requerido');
    }
    const { data, error } = await this.supabase.authClient().auth.refreshSession({
      refresh_token: token,
    });
    if (error || !data.session || !data.user) {
      throw new UnauthorizedException('sesión inválida');
    }
    return this.toSession(data.session, data.user);
  }

  private normalizeCredentials(email: string, password: string) {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_RE.test(normalizedEmail)) {
      throw new BadRequestException('Indica un correo válido');
    }
    if (!password || password.length < MIN_PASSWORD) {
      throw new BadRequestException(
        `La contraseña tiene que tener al menos ${MIN_PASSWORD} caracteres`,
      );
    }
    return { email: normalizedEmail, password };
  }

  private toSession(session: Session, user: User): AuthSessionResponse {
    return {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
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
