import { BadRequestException } from '@nestjs/common';
import { assertStrongPassword, evaluatePassword } from './password-policy';

describe('password-policy', () => {
  it('rechaza 123456 y otras claves comunes o cortas', () => {
    expect(evaluatePassword('123456')).toEqual(
      expect.arrayContaining(['minLength', 'letter', 'common', 'sequence']),
    );
    expect(evaluatePassword('password')).toContain('common');
    expect(evaluatePassword('abcdefghij')).toContain('number');
    expect(evaluatePassword('1234567890')).toEqual(
      expect.arrayContaining(['letter', 'common', 'sequence']),
    );
  });

  it('acepta una contraseña suficientemente fuerte', () => {
    expect(evaluatePassword('Caminar2026!')).toEqual([]);
    expect(() => assertStrongPassword('Caminar2026!', 'ana@example.com')).not.toThrow();
  });

  it('rechaza contraseñas que copian el correo', () => {
    expect(evaluatePassword('anaperez99', 'ana.perez@example.com')).not.toContain('email');
    expect(evaluatePassword('ana.perez99x', 'ana.perez@example.com')).toContain('email');
  });

  it('lanza el primer problema como BadRequest', () => {
    expect(() => assertStrongPassword('123456')).toThrow(BadRequestException);
  });
});
