import { createHash, randomBytes } from 'crypto';
import { s256Challenge, verifyS256 } from './pkce';

describe('pkce', () => {
  it('verifica S256 con el mismo verificador', () => {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = s256Challenge(verifier);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(verifyS256(verifier, challenge)).toBe(true);
  });

  it('rechaza un verificador distinto', () => {
    const verifier = randomBytes(32).toString('base64url');
    const other = randomBytes(32).toString('base64url');
    expect(verifyS256(other, s256Challenge(verifier))).toBe(false);
  });
});
