import { UnauthorizedException } from '@nestjs/common';
import { AuthorizationCodeStore } from './authorization-codes';
import { AuthService } from './auth.service';
import { AuthRateLimiter } from './rate-limit';
import { s256Challenge } from './pkce';
import { randomBytes } from 'crypto';

jest.mock('../supabase/supabase.service', () => ({
  SupabaseService: class {},
}));

function pkce() {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: s256Challenge(verifier) };
}

function session() {
  return {
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
  };
}

function user() {
  return { id: 'user-1', email: 'ana@example.com' };
}

describe('AuthService', () => {
  const authClient = {
    auth: {
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      refreshSession: jest.fn(),
      signOut: jest.fn(),
    },
  };
  const adminClient = {
    auth: {
      admin: {
        createUser: jest.fn(),
        signOut: jest.fn(),
      },
    },
  };
  const supabase = {
    authClient: () => authClient,
    adminClient: () => adminClient,
    hasServiceRole: () => false,
    asUser: jest.fn(),
  };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(
      supabase as never,
      new AuthorizationCodeStore(),
      new AuthRateLimiter(),
    );
  });

  it('no entrega tokens en el login: hay que canjear el código con PKCE', async () => {
    const pair = pkce();
    authClient.auth.signInWithPassword.mockResolvedValue({
      data: { session: session(), user: user() },
      error: null,
    });

    const issued = await service.login(
      'ana@example.com',
      '123456',
      pair.challenge,
      'S256',
      'test',
    );
    expect(issued.tokenType).toBe('authorization_code');
    expect(issued.authorizationCode).toHaveLength(43);

    const tokens = service.exchangeCode(issued.authorizationCode, pair.verifier);
    expect(tokens.accessToken).toBe('access-token');
    expect(tokens.refreshToken).toBe('refresh-token');
    expect(tokens.expiresIn).toBe(3600);
    expect(tokens.tokenType).toBe('Bearer');
  });

  it('quema el código si el verificador PKCE no coincide', async () => {
    const pair = pkce();
    authClient.auth.signInWithPassword.mockResolvedValue({
      data: { session: session(), user: user() },
      error: null,
    });
    const issued = await service.login(
      'ana@example.com',
      'clave',
      pair.challenge,
      'S256',
      'test-2',
    );
    expect(() => service.exchangeCode(issued.authorizationCode, pkce().verifier)).toThrow(
      UnauthorizedException,
    );
    expect(() => service.exchangeCode(issued.authorizationCode, pair.verifier)).toThrow(
      UnauthorizedException,
    );
  });

  it('rechaza registrar 123456', async () => {
    const pair = pkce();
    await expect(
      service.register('ana@example.com', '123456', pair.challenge, 'S256', 'test-3'),
    ).rejects.toThrow(/al menos 10 caracteres|común|letra/);
    expect(authClient.auth.signUp).not.toHaveBeenCalled();
  });

  it('pide a Supabase que el correo abra el deeplink de la app', async () => {
    const pair = pkce();
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      text: async () => '',
    } as Response);
    authClient.auth.signUp.mockResolvedValue({
      data: { session: null, user: user() },
      error: null,
    });

    await expect(
      service.register('ana@example.com', 'Caminar2026!', pair.challenge, 'S256', 'test-4'),
    ).resolves.toEqual({ ok: true });
    expect(authClient.auth.signUp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      password: 'Caminar2026!',
      options: { emailRedirectTo: 'com.saludapp://auth/callback' },
    });
    fetchSpy.mockRestore();
  });
});
