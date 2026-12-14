/**
 * Catálogo canônico de eventos de push / in-app (ATP-62 / ADR 0008).
 * Tipos e defaults de canal; textos PT-BR e payload sem dados sensíveis.
 * A caixa (ATP-65) continua usando os mesmos `eventType`s.
 */

import {
  NOTIFICATION_ERROR,
  NOTIFICATION_EVENT_TYPES,
  NotificationEventType,
  NotificationResourceType,
} from './notification.constants';

/** Papel de navegação esperado no Mobile (`intendedRole` / `audienceRole`). */
export type NotificationAudienceRole = 'owner' | 'mechanic';

/**
 * Quem deve receber o evento em relação ao vínculo / veículo.
 * A resolução concreta (ids) fica no orquestrador de envio — aqui só a regra.
 */
export type NotificationRecipientRule =
  | 'link_owner'
  | 'link_mechanic'
  | 'other_link_party'
  | 'other_vehicle_party'
  | 'vehicle_mechanics_with_grant';

export type NotificationCatalogEntry = {
  eventType: NotificationEventType;
  resourceType: NotificationResourceType;
  /** Default: mostrar na caixa in-app. */
  defaultInAppEnabled: boolean;
  /** Default: enviar push. */
  defaultPushEnabled: boolean;
  /** Destinatário típico (nunca o ator da ação). */
  recipientRule: NotificationRecipientRule;
  /**
   * Papel de navegação quando é fixo no evento.
   * Quando `null`, o orquestrador preenche com o papel do destinatário.
   */
  defaultIntendedRole: NotificationAudienceRole | null;
  titleTemplate: string;
  bodyTemplate: string;
};

/** Contexto seguro para interpolação — sem documento, CNH ou valores monetários. */
export type NotificationCopyContext = {
  /** Nome de exibição do ator (ex.: displayName do mecânico ou name do dono). */
  actorDisplayName?: string | null;
  /** Placa ou rótulo curto do veículo (já mascarado pelo chamador, se necessário). */
  vehicleLabel?: string | null;
};

export type NotificationCopy = {
  title: string;
  body: string;
};

export type BuildPushDataInput = {
  eventType: NotificationEventType;
  notificationId: string;
  resourceType: NotificationResourceType;
  resourceId: string;
  intendedRole: NotificationAudienceRole;
  accountUserId: string;
};

/** Campos `data` do Expo push alinhados ao parser do Mobile. */
export type NotificationPushData = {
  eventType: NotificationEventType;
  type: NotificationEventType;
  notificationId: string;
  resourceType: NotificationResourceType;
  resourceId: string;
  intendedRole: NotificationAudienceRole;
  audienceRole: NotificationAudienceRole;
  accountUserId: string;
  userId: string;
};

const CATALOG_BY_TYPE: Record<
  NotificationEventType,
  NotificationCatalogEntry
> = {
  MECHANIC_LINK_REQUESTED: {
    eventType: 'MECHANIC_LINK_REQUESTED',
    resourceType: 'mechanic_link',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'link_owner',
    defaultIntendedRole: 'owner',
    titleTemplate: 'Pedido de vínculo',
    bodyTemplate:
      '{actorDisplayName} solicitou vínculo com a sua conta. Revise o pedido.',
  },
  MECHANIC_LINK_ACCEPTED: {
    eventType: 'MECHANIC_LINK_ACCEPTED',
    resourceType: 'mechanic_link',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'link_mechanic',
    defaultIntendedRole: 'mechanic',
    titleTemplate: 'Vínculo aceito',
    bodyTemplate:
      '{actorDisplayName} aceitou o vínculo. Você já pode ver os veículos concedidos.',
  },
  MECHANIC_LINK_REJECTED: {
    eventType: 'MECHANIC_LINK_REJECTED',
    resourceType: 'mechanic_link',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'link_mechanic',
    defaultIntendedRole: 'mechanic',
    titleTemplate: 'Vínculo recusado',
    bodyTemplate: '{actorDisplayName} recusou o pedido de vínculo.',
  },
  MECHANIC_LINK_REVOKED: {
    eventType: 'MECHANIC_LINK_REVOKED',
    resourceType: 'mechanic_link',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'other_link_party',
    defaultIntendedRole: null,
    titleTemplate: 'Vínculo encerrado',
    bodyTemplate: '{actorDisplayName} encerrou o vínculo.',
  },
  MAINTENANCE_CREATED: {
    eventType: 'MAINTENANCE_CREATED',
    resourceType: 'maintenance',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'other_vehicle_party',
    defaultIntendedRole: null,
    titleTemplate: 'Novo reparo',
    bodyTemplate:
      '{actorDisplayName} registrou um reparo{vehicleSuffix}.',
  },
  MAINTENANCE_UPDATED: {
    eventType: 'MAINTENANCE_UPDATED',
    resourceType: 'maintenance',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'other_vehicle_party',
    defaultIntendedRole: null,
    titleTemplate: 'Reparo atualizado',
    bodyTemplate:
      '{actorDisplayName} atualizou um reparo{vehicleSuffix}.',
  },
  ESTIMATE_CREATED: {
    eventType: 'ESTIMATE_CREATED',
    resourceType: 'estimate',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'other_vehicle_party',
    defaultIntendedRole: null,
    titleTemplate: 'Novo orçamento',
    bodyTemplate:
      '{actorDisplayName} criou um orçamento{vehicleSuffix}.',
  },
  ESTIMATE_FINALIZED: {
    eventType: 'ESTIMATE_FINALIZED',
    resourceType: 'estimate',
    defaultInAppEnabled: true,
    defaultPushEnabled: true,
    recipientRule: 'vehicle_mechanics_with_grant',
    defaultIntendedRole: 'mechanic',
    titleTemplate: 'Orçamento finalizado',
    bodyTemplate:
      '{actorDisplayName} finalizou um orçamento{vehicleSuffix}.',
  },
};

/** Lista ordenada igual a `NOTIFICATION_EVENT_TYPES` (preferências / OpenAPI). */
export const NOTIFICATION_EVENT_CATALOG: readonly NotificationCatalogEntry[] =
  NOTIFICATION_EVENT_TYPES.map((eventType) => CATALOG_BY_TYPE[eventType]);

export function isKnownNotificationEventType(
  eventType: string,
): eventType is NotificationEventType {
  return (NOTIFICATION_EVENT_TYPES as readonly string[]).includes(eventType);
}

export function getCatalogEntry(
  eventType: NotificationEventType,
): NotificationCatalogEntry {
  const entry = CATALOG_BY_TYPE[eventType];
  if (!entry) {
    throw new Error(
      NOTIFICATION_ERROR.UNKNOWN_EVENT_TYPE + ': ' + String(eventType),
    );
  }
  return entry;
}

function safeLabel(value: string | null | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

function applyTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    return vars[key] ?? '';
  });
}

/**
 * Resolve título e corpo em português a partir do catálogo.
 * Não interpola documento, CNH, e-mail ou valores monetários.
 */
export function resolveNotificationCopy(
  eventType: NotificationEventType,
  context: NotificationCopyContext = {},
): NotificationCopy {
  const entry = getCatalogEntry(eventType);
  const actorDisplayName = safeLabel(context.actorDisplayName, 'Alguém');
  const vehicleLabel = context.vehicleLabel?.trim();
  const vehicleSuffix =
    vehicleLabel && vehicleLabel.length > 0 ? ` em ${vehicleLabel}` : '';

  return {
    title: applyTemplate(entry.titleTemplate, { actorDisplayName, vehicleSuffix }),
    body: applyTemplate(entry.bodyTemplate, { actorDisplayName, vehicleSuffix }),
  };
}

/**
 * Monta o `data` do push (e espelho útil para deep link).
 * Sem PII além de ids opacos e papel de navegação.
 */
export function buildPushData(input: BuildPushDataInput): NotificationPushData {
  return {
    eventType: input.eventType,
    type: input.eventType,
    notificationId: input.notificationId,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    intendedRole: input.intendedRole,
    audienceRole: input.intendedRole,
    accountUserId: input.accountUserId,
    userId: input.accountUserId,
  };
}

/**
 * Regra transversal: nunca notificar quem executou a ação.
 * Deduplica e remove o `actorId` quando presente.
 */
export function excludeActorFromRecipients(
  recipientIds: readonly string[],
  actorId?: string | null,
): string[] {
  const unique = [...new Set(recipientIds.filter(Boolean))];
  if (!actorId) return unique;
  return unique.filter((id) => id !== actorId);
}

/**
 * Resolve o papel de navegação do destinatário.
 * Usa o default do evento quando fixo; senão o papel informado pelo orquestrador.
 */
export function resolveIntendedRole(
  eventType: NotificationEventType,
  recipientRole: NotificationAudienceRole,
): NotificationAudienceRole {
  const entry = getCatalogEntry(eventType);
  return entry.defaultIntendedRole ?? recipientRole;
}
