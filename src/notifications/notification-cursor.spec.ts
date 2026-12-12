import {
  decodeNotificationCursor,
  encodeNotificationCursor,
} from './notification-cursor';

describe('notification-cursor', () => {
  it('round-trips createdAt and id', () => {
    const createdAt = new Date('2026-12-11T22:00:00.000Z');
    const encoded = encodeNotificationCursor({ createdAt, id: 'clxnotif123' });
    expect(decodeNotificationCursor(encoded)).toEqual({
      createdAt,
      id: 'clxnotif123',
    });
  });

  it('returns null for invalid payloads', () => {
    expect(decodeNotificationCursor('not-valid')).toBeNull();
    expect(decodeNotificationCursor('')).toBeNull();
    expect(
      decodeNotificationCursor(
        Buffer.from('bad|', 'utf8').toString('base64url'),
      ),
    ).toBeNull();
  });
});
