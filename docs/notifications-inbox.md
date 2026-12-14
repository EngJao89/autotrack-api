# Caixa de notificações (ATP-65)

Contrato da API para histórico in-app, leitura e preferências. O **serviço de envio** (ATP-64) persiste as linhas via `NotificationsService.create` e consulta `isPushEnabled` antes do push.

## Catálogo MVP

Tipos em `src/notifications/notification.constants.ts`. Destinatários, templates PT-BR e payload de navegação: `src/notifications/notification-catalog.ts` ([ATP-62](push-event-catalog.md) / [ADR 0008](adr/0008-push-event-catalog.md)).

| eventType | resourceType típico |
|---|---|
| `MECHANIC_LINK_REQUESTED` / `_ACCEPTED` / `_REJECTED` / `_REVOKED` | `mechanic_link` |
| `MAINTENANCE_CREATED` / `_UPDATED` | `maintenance` |
| `ESTIMATE_CREATED` / `_FINALIZED` | `estimate` |

Defaults de canal: in-app e push habilitados. Novos tipos exigem atualizar o catálogo (ATP-62) e este contrato.

## Isolamento e LGPD

- Toda consulta/filtro usa `userId` do ator autenticado.
- Marcar como lida de outro usuário → `404` (sem vazar existência).
- Resposta pública: `id`, `type`, `title`, `body`, `resource`, `createdAt`, `readAt`.
- Campos internos (`actorId`, `idempotencyKey`, `userId`) **não** saem na API.
- Exclusão da conta: CASCADE em `Notification` e `NotificationPreference` (dados de UX). **Não** exclui veículos, manutenções, orçamentos ou vínculos.
- Retenção da caixa: **90 dias** (`NOTIFICATION_RETENTION_DAYS`); `purgeExpired()` remove só notificações antigas.

## Paginação

Keyset estável: `ORDER BY createdAt DESC, id DESC` + cursor opaco (`base64url` de `createdAt|id`). `limit` default 20, máx. 50. Garante ausência de duplicidade/omissão entre páginas.

## Preferências

- `GET` devolve **todos** os tipos do catálogo; sem override → `isDefault: true` com defaults.
- `PUT` faz upsert por `eventType`.
- `inAppEnabled: false` → `create()` não persiste na caixa.
- `pushEnabled: false` → o envio (ATP-64) deve pular o push.

## Endpoints

Ver tabela em [`README.md`](../README.md#notifications-caixa-in-app).
