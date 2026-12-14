# Registro e gestão de dispositivos para push (ATP-63)

Permite que cada usuário (proprietário ou mecânico) registre os dispositivos que devem receber push via Expo Push API. O **serviço de envio** (ATP-64) consome `listActiveTokens` e `deactivateInvalidTokens`.

## Modelo

`PushDevice`:

| Campo | Notas |
|---|---|
| `userId` | Ator autenticado (nunca aceito do body) |
| `pushToken` | Expo (`ExponentPushToken[…]` / `ExpoPushToken[…]`); único entre **ativos** (índice parcial) |
| `platform` | `IOS` \| `ANDROID` \| `WEB` |
| `deviceId` | Identificador estável da instalação no cliente (opcional) |
| `active` | Soft-deactivate em logout / reatribuição / provedor / inatividade |
| `lastUsedAt` | Atualizado a cada registro |
| `deactivatedAt` / `deactivationReason` | Auditoria interna (não exposta na API) |

Exclusão da conta: `ON DELETE CASCADE` (LGPD — remove tokens com o usuário).

## Regras

1. **Idempotência**: `PUT /v1/devices` com o mesmo token do mesmo usuário atualiza plataforma/`deviceId`/`lastUsedAt`.
2. **Reatribuição**: token ativo de outra conta → desativa vínculo anterior (`REASSIGNED`) e registra para o usuário atual.
3. **Limite**: no máximo **10** dispositivos ativos por usuário (`DEVICE_LIMIT_EXCEEDED`).
4. **Logout**: `POST /v1/devices/unregister` com `pushToken` e/ou `deviceId` (`LOGOUT`).
5. **Provedor**: `deactivateInvalidTokens` marca `PROVIDER_INVALID` (recibos Expo).
6. **Inatividade**: `purgeInactive` (default 90 dias) marca `INACTIVITY`.

## Endpoints

Ver tabela em [`README.md`](../README.md#devices-push).

Resposta pública: `id`, `pushToken`, `platform`, `deviceId`, `active`, `lastUsedAt`, `createdAt`, `updatedAt` — sem `userId` / `deactivationReason`.

## Isolamento

- Toda operação usa `userId` do `UserContextGuard` (Bearer Firebase ou `X-User-Id` local).
- `DELETE /v1/devices/:id` de outro usuário → `404` (sem vazar existência).
