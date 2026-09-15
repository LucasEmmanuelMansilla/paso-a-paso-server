import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import type { AuthSessionResponse } from './auth.types';

const TTL_MS = 60_000;

type PendingAuthorization = {
  codeChallenge: string;
  session: AuthSessionResponse;
  expiresAt: number;
};

@Injectable()
export class AuthorizationCodeStore {
  private readonly pending = new Map<string, PendingAuthorization>();

  issue(codeChallenge: string, session: AuthSessionResponse): string {
    this.sweep();
    const code = randomBytes(32).toString('base64url');
    this.pending.set(code, {
      codeChallenge,
      session,
      expiresAt: Date.now() + TTL_MS,
    });
    return code;
  }

  consume(code: string): PendingAuthorization | null {
    this.sweep();
    const pending = this.pending.get(code);
    this.pending.delete(code);
    if (!pending || pending.expiresAt <= Date.now()) {
      return null;
    }
    return pending;
  }

  ttlSeconds(): number {
    return TTL_MS / 1000;
  }

  private sweep(): void {
    const now = Date.now();
    for (const [code, pending] of this.pending) {
      if (pending.expiresAt <= now) {
        this.pending.delete(code);
      }
    }
  }
}
