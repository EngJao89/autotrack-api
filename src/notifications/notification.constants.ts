/**
 * Tipos e limites da caixa de notificações (ATP-65).
 * Catálogo completo (destinatários, textos, payload): `notification-catalog.ts` (ATP-62 / ADR 0008).
 */

export const NOTIFICATION_EVENT_TYPES = [
  'MECHANIC_LINK_REQUESTED',
  'MECHANIC_LINK_ACCEPTED',
  'MECHANIC_LINK_REJECTED',
  'MECHANIC_LINK_REVOKED',
  'MAINTENANCE_CREATED',
  'MAINTENANCE_UPDATED',
  'ESTIMATE_CREATED',
  'ESTIMATE_FINALIZED',
] as const;

export type NotificationEventType =
  (typeof NOTIFICATION_EVENT_TYPES)[number];

export const NOTIFICATION_RESOURCE_TYPES = [
  'mechanic_link',
  'maintenance',
  'estimate',
  'vehicle',
] as const;

export type NotificationResourceType =
  (typeof NOTIFICATION_RESOURCE_TYPES)[number];

/** Retenção da caixa (dias). Após o prazo, elegível a purge; conta excluída → CASCADE. */
export const NOTIFICATION_RETENTION_DAYS = 90;

export const NOTIFICATION_LIST_DEFAULT_LIMIT = 20;
export const NOTIFICATION_LIST_MAX_LIMIT = 50;

export const NOTIFICATION_ERROR = {
  UNKNOWN_EVENT_TYPE: 'UNKNOWN_EVENT_TYPE',
} as const;
