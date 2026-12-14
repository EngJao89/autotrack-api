import {
  NOTIFICATION_EVENT_CATALOG,
  buildPushData,
  excludeActorFromRecipients,
  getCatalogEntry,
  isKnownNotificationEventType,
  resolveIntendedRole,
  resolveNotificationCopy,
} from './notification-catalog';
import { NOTIFICATION_EVENT_TYPES } from './notification.constants';

describe('notification-catalog (ATP-62)', () => {
  it('covers every known event type exactly once', () => {
    expect(NOTIFICATION_EVENT_CATALOG).toHaveLength(
      NOTIFICATION_EVENT_TYPES.length,
    );
    const types = NOTIFICATION_EVENT_CATALOG.map((e) => e.eventType);
    expect(new Set(types).size).toBe(types.length);
    for (const eventType of NOTIFICATION_EVENT_TYPES) {
      expect(types).toContain(eventType);
      expect(isKnownNotificationEventType(eventType)).toBe(true);
    }
  });

  it('rejects unknown event types', () => {
    expect(isKnownNotificationEventType('REMINDER_DUE')).toBe(false);
    expect(() => getCatalogEntry('REMINDER_DUE' as never)).toThrow(
      /UNKNOWN_EVENT_TYPE/,
    );
  });

  it('maps link request to owner and accept/reject to mechanic', () => {
    expect(getCatalogEntry('MECHANIC_LINK_REQUESTED')).toMatchObject({
      resourceType: 'mechanic_link',
      recipientRule: 'link_owner',
      defaultIntendedRole: 'owner',
    });
    expect(getCatalogEntry('MECHANIC_LINK_ACCEPTED')).toMatchObject({
      recipientRule: 'link_mechanic',
      defaultIntendedRole: 'mechanic',
    });
    expect(getCatalogEntry('MECHANIC_LINK_REJECTED')).toMatchObject({
      recipientRule: 'link_mechanic',
      defaultIntendedRole: 'mechanic',
    });
    expect(getCatalogEntry('MECHANIC_LINK_REVOKED')).toMatchObject({
      recipientRule: 'other_link_party',
      defaultIntendedRole: null,
    });
  });

  it('maps estimate finalized to mechanics with grant', () => {
    expect(getCatalogEntry('ESTIMATE_FINALIZED')).toMatchObject({
      resourceType: 'estimate',
      recipientRule: 'vehicle_mechanics_with_grant',
      defaultIntendedRole: 'mechanic',
    });
  });

  it('resolves Portuguese copy with safe placeholders only', () => {
    const copy = resolveNotificationCopy('MECHANIC_LINK_REQUESTED', {
      actorDisplayName: 'Oficina Silva',
      vehicleLabel: 'ABC1D23',
    });
    expect(copy.title).toBe('Pedido de vínculo');
    expect(copy.body).toContain('Oficina Silva');
    expect(copy.body).not.toMatch(/\d{11}/);
    expect(copy.body).not.toMatch(/R\$|centavos|cents/i);
  });

  it('falls back when actor name is missing and appends vehicle label', () => {
    const copy = resolveNotificationCopy('MAINTENANCE_CREATED', {
      vehicleLabel: 'Gol 2018',
    });
    expect(copy.body).toContain('Alguém');
    expect(copy.body).toContain('em Gol 2018');
  });

  it('builds push data aligned with the mobile parser fields', () => {
    const data = buildPushData({
      eventType: 'ESTIMATE_CREATED',
      notificationId: 'notif_1',
      resourceType: 'estimate',
      resourceId: 'est_1',
      intendedRole: 'owner',
      accountUserId: 'user_1',
    });

    expect(data).toEqual({
      eventType: 'ESTIMATE_CREATED',
      type: 'ESTIMATE_CREATED',
      notificationId: 'notif_1',
      resourceType: 'estimate',
      resourceId: 'est_1',
      intendedRole: 'owner',
      audienceRole: 'owner',
      accountUserId: 'user_1',
      userId: 'user_1',
    });
    expect(JSON.stringify(data)).not.toMatch(/document|cnh|costCents/i);
  });

  it('excludes the actor and deduplicates recipients', () => {
    expect(
      excludeActorFromRecipients(['a', 'b', 'a', 'c'], 'a'),
    ).toEqual(['b', 'c']);
    expect(excludeActorFromRecipients(['a', 'b'], null)).toEqual(['a', 'b']);
    expect(excludeActorFromRecipients(['a', ''], 'x')).toEqual(['a']);
  });

  it('resolves intendedRole from catalog default or recipient role', () => {
    expect(resolveIntendedRole('MECHANIC_LINK_REQUESTED', 'mechanic')).toBe(
      'owner',
    );
    expect(resolveIntendedRole('MECHANIC_LINK_REVOKED', 'mechanic')).toBe(
      'mechanic',
    );
    expect(resolveIntendedRole('MAINTENANCE_UPDATED', 'owner')).toBe('owner');
  });

  it('enables in-app and push by default for the MVP catalog', () => {
    for (const entry of NOTIFICATION_EVENT_CATALOG) {
      expect(entry.defaultInAppEnabled).toBe(true);
      expect(entry.defaultPushEnabled).toBe(true);
    }
  });
});
