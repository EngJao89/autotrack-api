import {
  formatInviteCode,
  generateInviteCode,
  hashInviteCode,
  normalizeInviteCode,
} from './invite-code';

describe('invite code', () => {
  it('generates 10 chars without ambiguous symbols', () => {
    for (let i = 0; i < 50; i++) {
      expect(generateInviteCode()).toMatch(/^[A-HJKMNP-Z2-9]{10}$/);
    }
  });

  it('formats as XXXXX-XXXXX', () => {
    expect(formatInviteCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
  });

  it('normalizes case, dashes and spaces typed by the mechanic', () => {
    expect(normalizeInviteCode(' abcde-fghjk ')).toBe('ABCDEFGHJK');
    expect(normalizeInviteCode('abcde fghjk')).toBe('ABCDEFGHJK');
  });

  it('hashes deterministically and never equals the plain code', () => {
    const hash = hashInviteCode('ABCDEFGHJK');
    expect(hash).toBe(hashInviteCode('ABCDEFGHJK'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('ABCDEFGHJK');
  });
});
