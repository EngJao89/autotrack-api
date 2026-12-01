import { createHash, randomBytes } from 'node:crypto';

/** Crockford-like alphabet without 0/O and 1/I/L to avoid transcription errors. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

export const MECHANIC_INVITE_TTL_MS = 24 * 60 * 60 * 1000;

/** 10 chars from 32 symbols (~50 bits). 256 % 32 === 0, so no modulo bias. */
export function generateInviteCode(): string {
  return Array.from(
    randomBytes(CODE_LENGTH),
    (byte) => ALPHABET[byte % ALPHABET.length],
  ).join('');
}

/** Display format: `ABCDE-FGHJK`. */
export function formatInviteCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/** Accepts any case/separators typed by the mechanic. */
export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Only the hash is stored; the plain code is shown once to the owner. */
export function hashInviteCode(normalizedCode: string): string {
  return createHash('sha256').update(normalizedCode).digest('hex');
}
