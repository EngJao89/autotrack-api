/**
 * Catálogo MVP de eventos de notificação (ATP-65).
 * Tipos novos ficam fora do escopo desta task; o ADR de catálogo (push events)
 * pode refinar textos/destinatários sem mudar o contrato da caixa.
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

export type NotificationCatalogEntry = {
  eventType: NotificationEventType;
  /** Default: mostrar na caixa in-app. */
  defaultInAppEnabled: boolean;
  /** Default: enviar push. */
  defaultPushEnabled: boolean;
};

/** Defaults do catálogo — ausência de preferência do usuário usa estes valores. */
export const NOTIFICATION_EVENT_CATALOG: readonly NotificationCatalogEntry[] =
  NOTIFICATION_EVENT_TYPES.map((eventType) => ({
    eventType,
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
  }));

/** Retenção da caixa (dias). Após o prazo, elegível a purge; conta excluída → CASCADE. */
export const NOTIFICATION_RETENTION_DAYS = 90;

export const NOTIFICATION_LIST_DEFAULT_LIMIT = 20;
export const NOTIFICATION_LIST_MAX_LIMIT = 50;

export const NOTIFICATION_ERROR = {
  UNKNOWN_EVENT_TYPE: 'UNKNOWN_EVENT_TYPE',
} as const;
