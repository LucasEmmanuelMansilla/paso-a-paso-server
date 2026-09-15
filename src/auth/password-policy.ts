import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

const COMMON_PASSWORDS = new Set(
  [
    '123456',
    '1234567',
    '12345678',
    '123456789',
    '1234567890',
    '12345678910',
    'password',
    'password1',
    'password12',
    'password123',
    'qwerty',
    'qwerty123',
    'qwertyuiop',
    'abc123',
    'abcd1234',
    '111111',
    '11111111',
    '000000',
    '00000000',
    '123123',
    '123123123',
    '654321',
    'admin',
    'admin123',
    'letmein',
    'welcome',
    'welcome1',
    'iloveyou',
    'monkey',
    'dragon',
    'master',
    'login',
    'passw0rd',
    'p@ssw0rd',
    'p@ssword',
    'contraseña',
    'contrasena',
    'contrasena1',
    'clave123',
    'espana',
    'españa',
    'madrid',
    'pasoapaso',
    'pasoapaso1',
    'saludapp',
    '1q2w3e4r',
    '1qaz2wsx',
    'zaq12wsx',
    'qazwsx',
    'asdfgh',
    'zxcvbn',
    'starwars',
    'football',
    'baseball',
    'princess',
    'sunshine',
    'shadow',
    'trustno1',
    'whatever',
    'hello123',
    'welcome123',
  ].map(value => value.toLowerCase()),
);

const SEQUENCES = [
  '0123456789',
  '9876543210',
  'abcdefghijklmnopqrstuvwxyz',
  'zyxwvutsrqponmlkjihgfedcba',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
];

export type PasswordIssue =
  | 'minLength'
  | 'maxLength'
  | 'letter'
  | 'number'
  | 'common'
  | 'repeat'
  | 'sequence'
  | 'email';

const ISSUE_MESSAGES: Record<PasswordIssue, string> = {
  minLength: `La contraseña tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres`,
  maxLength: `La contraseña no puede superar ${MAX_PASSWORD_LENGTH} caracteres`,
  letter: 'Incluye al menos una letra',
  number: 'Incluye al menos un número',
  common: 'Tu contraseña es demasiado débil. Elige otra más segura.',
  repeat: 'No uses el mismo carácter repetido',
  sequence: 'Evita secuencias fáciles como 123456 o qwerty',
  email: 'La contraseña no puede parecerse a tu correo',
};

export function evaluatePassword(password: string, email = ''): PasswordIssue[] {
  const issues: PasswordIssue[] = [];
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    issues.push('minLength');
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    issues.push('maxLength');
  }
  if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(password)) {
    issues.push('letter');
  }
  if (!/\d/.test(password)) {
    issues.push('number');
  }
  const normalized = password.toLowerCase();
  if (COMMON_PASSWORDS.has(normalized) || COMMON_PASSWORDS.has(normalized.replace(/\s+/g, ''))) {
    issues.push('common');
  }
  if (password.length >= 6 && /^(.)\1+$/.test(password)) {
    issues.push('repeat');
  }
  if (containsSequence(normalized)) {
    issues.push('sequence');
  }
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 3 && normalized.includes(local)) {
    issues.push('email');
  }
  return issues;
}

export function assertStrongPassword(password: string, email = ''): void {
  const issue = evaluatePassword(password, email)[0];
  if (issue) {
    throw new BadRequestException(ISSUE_MESSAGES[issue]);
  }
}

export async function assertNotPwned(password: string): Promise<void> {
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: {
        'Add-Padding': 'true',
        'User-Agent': 'paso-a-paso-server',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      return;
    }
    const body = await response.text();
    const leaked = body.split(/\r?\n/).some(line => {
      const [hash] = line.split(':');
      return hash?.trim().toUpperCase() === suffix;
    });
    if (leaked) {
      throw new BadRequestException(
        'Tu contraseña contiene datos personales como nombre, email, teléfono, etc. Elige otra.',
      );
    }
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }
  } finally {
    clearTimeout(timer);
  }
}

function containsSequence(value: string): boolean {
  if (value.length < 6) {
    return false;
  }
  return SEQUENCES.some(sequence => {
    for (let index = 0; index <= sequence.length - 6; index += 1) {
      if (value.includes(sequence.slice(index, index + 6))) {
        return true;
      }
    }
    return false;
  });
}
