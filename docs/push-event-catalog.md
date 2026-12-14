# Catálogo de eventos e regras de push (ATP-62)

Fonte canônica de **quais** eventos notificam, **quem** recebe, **textos** PT-BR e **payload** de navegação. Decisão: [`docs/adr/0008-push-event-catalog.md`](adr/0008-push-event-catalog.md).

Implementação: `src/notifications/notification-catalog.ts` (+ tipos/limites em `notification.constants.ts`).

## Escopo

| Inclui | Não inclui |
|---|---|
| 8 `eventType`s do MVP (vínculo, reparo, orçamento) | Lembretes por data / manutenção periódica |
| Regras de destinatário e “nunca o ator” | Serviço HTTP de envio (ATP-64) |
| Templates de título/corpo e `data` do push | UI Mobile / deep link runtime |
| Defaults de preferência in-app e push | Novos tipos sem atualizar este catálogo |

A **caixa** (listar / lidas / preferências) permanece em [`notifications-inbox.md`](notifications-inbox.md). **Dispositivos** em [`push-devices.md`](push-devices.md).

## Catálogo

| eventType | resourceType | recipientRule | intendedRole default |
|---|---|---|---|
| `MECHANIC_LINK_REQUESTED` | `mechanic_link` | `link_owner` | `owner` |
| `MECHANIC_LINK_ACCEPTED` | `mechanic_link` | `link_mechanic` | `mechanic` |
| `MECHANIC_LINK_REJECTED` | `mechanic_link` | `link_mechanic` | `mechanic` |
| `MECHANIC_LINK_REVOKED` | `mechanic_link` | `other_link_party` | (papel do destinatário) |
| `MAINTENANCE_CREATED` | `maintenance` | `other_vehicle_party` | (papel do destinatário) |
| `MAINTENANCE_UPDATED` | `maintenance` | `other_vehicle_party` | (papel do destinatário) |
| `ESTIMATE_CREATED` | `estimate` | `other_vehicle_party` | (papel do destinatário) |
| `ESTIMATE_FINALIZED` | `estimate` | `vehicle_mechanics_with_grant` | `mechanic` |

Defaults: `defaultInAppEnabled = true`, `defaultPushEnabled = true`.

### Significado das recipient rules

| Regra | Resolução |
|---|---|
| `link_owner` | `MechanicLink.ownerId` |
| `link_mechanic` | `MechanicLink.mechanicId` |
| `other_link_party` | O id do vínculo que **não** é o `actorId` |
| `other_vehicle_party` | Se ator = dono → mecânicos com grant ativo; se ator = mecânico → dono do veículo |
| `vehicle_mechanics_with_grant` | Mecânicos com vínculo `ACTIVE` e concessão não revogada no veículo do recurso |

Sempre filtrar com `excludeActorFromRecipients` antes de persistir ou enviar.

## Helpers

| Função | Uso |
|---|---|
| `getCatalogEntry(eventType)` | Entrada tipada (recurso, regra, templates) |
| `resolveNotificationCopy(eventType, context)` | `title` / `body` PT-BR (`actorDisplayName`, `vehicleLabel`) |
| `buildPushData({…})` | `data` do Expo push |
| `excludeActorFromRecipients(ids, actorId)` | Remove o ator; deduplica |
| `resolveIntendedRole(eventType, recipientRole)` | Default fixo do evento ou papel do destinatário |

## Texto e LGPD

Permitido no título/corpo: nome de exibição do ator; rótulo curto do veículo (ex.: placa).

**Proibido** no texto visível (lock screen / inbox preview): documento (CPF/CNPJ), CNH, e-mail, telefone, valores monetários ou totais de orçamento.

## Payload de push (`data`)

`buildPushData` produz: `eventType`/`type`, `notificationId`, `resourceType`/`resourceId`, `intendedRole`/`audienceRole`, `accountUserId`/`userId`.

Deep link no Mobile: `resourceType` + `resourceId` + `intendedRole`.

## Fluxo esperado (produtor → envio)

1. Mutação de domínio (ex.: aceite de vínculo, update de manutenção).
2. Resolver destinatários pela `recipientRule` + contexto.
3. `excludeActorFromRecipients`.
4. Para cada destinatário: `isInAppEnabled` → `NotificationsService.create` (copy do catálogo); `isPushEnabled` + tokens (ATP-63) → envio (ATP-64) com `buildPushData`.
5. Idempotência via `idempotencyKey` quando a mutação puder ser retentada.

## Preferências

O contrato HTTP de preferências **não** muda: lista o catálogo completo. Ver [`notifications-inbox.md`](notifications-inbox.md).

## Evolução

Novos eventos exigem entrada em `NOTIFICATION_EVENT_TYPES` + catálogo, atualização deste guia e do ADR, alinhamento Mobile e testes do catálogo.
