import { createHash, timingSafeEqual } from 'crypto';

const PKCE_CHAR = /^[A-Za-z0-9\-._~]{43,128}$/;

export function isValidCodeChallenge(challenge: string): boolean {
  return PKCE_CHAR.test(challenge);
}

export function isValidCodeVerifier(verifier: string): boolean {
  return PKCE_CHAR.test(verifier);
}

export function s256Challenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function verifyS256(verifier: string, challenge: string): boolean {
  if (!isValidCodeVerifier(verifier) || !isValidCodeChallenge(challenge)) {
    return false;
  }
  const computed = Buffer.from(s256Challenge(verifier));
  const expected = Buffer.from(challenge);
  if (computed.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(computed, expected);
}
