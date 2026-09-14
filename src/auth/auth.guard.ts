import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import type { AuthUser } from './auth.types';

function readBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token.trim();
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      headers?: { authorization?: string };
      user?: AuthUser;
    }>();
    const token = readBearerToken(request.headers?.authorization);
    if (!token) {
      throw new UnauthorizedException('sesión requerida');
    }

    const { data, error } = await this.supabase.authClient().auth.getUser(token);
    if (error || !data.user) {
      throw new UnauthorizedException('sesión inválida');
    }

    request.user = {
      id: data.user.id,
      email: data.user.email ?? '',
      accessToken: token,
    };
    return true;
  }
}
