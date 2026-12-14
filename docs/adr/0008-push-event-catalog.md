# ADR 0008 — Catálogo de eventos e regras de push (usuário e mecânico)

- **Status:** Aceito
- **Data de registro:** 2026-12-13
- **Decisão original (se conhecida):** 2026-12-13 (ATP-62)
- **Owners / revisores:** João Ricardo (produto/API)
- **Escopo:** Transversal
- **Fonte (se transversal):** `autotrack-api`

## Contexto e problema

O AutoTrack passa a ter dois papéis de navegação ([ADR 0005](0005-user-roles-and-authorization.md) / [ADR 0007](0007-user-mechanic-roles-domain-model.md)) e vínculo proprietário ↔ mecânico ([ADR 0004](0004-mechanic-access-model.md)). A caixa in-app (ATP-65) e o registro de dispositivos (ATP-63) já existem; o envio de push (ATP-64) e os produtores de domínio precisam de **uma única fonte** de:

1. quais eventos geram notificação;
2. quem pode receber (papel + vínculo / concessão);
3. textos em português e destino de navegação;
4. formato do payload (sem dados sensíveis na tela bloqueada).

A task **ATP-62** pede registrar essas decisões **antes** de acoplar produtores e o serviço de envio.

## Restrições relevantes

- **Um sistema compartilhado** por proprietário e mecânico (mesmos `eventType`s, mesma caixa e preferências).
- **LGPD / minimização:** o texto visível (título/corpo e lock screen) **não** pode incluir documento, CNH, e-mail ou valores monetários detalhados.
- **Consentimento de acesso:** só notificar quem tem direito ao recurso (dono, vínculo ativo ou concessão de veículo).
- **Nunca notificar o ator** da ação — somente a contraparte.
- Tipos já expostos na caixa MVP permanecem estáveis; evolução de lembretes fica fora do primeiro corte.

## Alternativas consideradas

| Alternativa | Por que não (ou por que descartada) |
|---|---|
| Catálogos separados por papel (`ownerEvents` / `mechanicEvents`) | Duplica preferências e contratos; o Mobile já trata um inbox por conta. |
| Textos livres só no orquestrador, sem templates | Textos inconsistentes e risco de vazar PII/valores na tela bloqueada. |
| Payload só com `title`/`body` sem `resource` / papel | Impede deep link confiável e a task Mobile de abrir a tela correta por papel. |
| Lembretes (data prevista, manutenção periódica) no MVP | Evolução opcional; fora do escopo ATP-62. |

## Decisão

### Catálogo canônico

Fonte de verdade no código: `src/notifications/notification-catalog.ts` (tipos base em `notification.constants.ts`).

| eventType | resourceType | Destinatário (regra) | Papel de navegação default |
|---|---|---|---|
| `MECHANIC_LINK_REQUESTED` | `mechanic_link` | Proprietário do vínculo (`link_owner`) | `owner` |
| `MECHANIC_LINK_ACCEPTED` | `mechanic_link` | Mecânico do vínculo (`link_mechanic`) | `mechanic` |
| `MECHANIC_LINK_REJECTED` | `mechanic_link` | Mecânico do vínculo (`link_mechanic`) | `mechanic` |
| `MECHANIC_LINK_REVOKED` | `mechanic_link` | Outro lado do vínculo (`other_link_party`) | papel do destinatário |
| `MAINTENANCE_CREATED` | `maintenance` | Contraparte do veículo (`other_vehicle_party`) | papel do destinatário |
| `MAINTENANCE_UPDATED` | `maintenance` | Contraparte do veículo (`other_vehicle_party`) | papel do destinatário |
| `ESTIMATE_CREATED` | `estimate` | Contraparte do veículo (`other_vehicle_party`) | papel do destinatário |
| `ESTIMATE_FINALIZED` | `estimate` | Mecânicos com concessão ativa (`vehicle_mechanics_with_grant`) | `mechanic` |

Defaults de canal: **in-app e push habilitados** (sobrepostos por `NotificationPreference`).

Mapeamento das propostas da ATP-62:

- Reparo criado/atualizado / mudança de estado → `MAINTENANCE_CREATED` / `MAINTENANCE_UPDATED`.
- Orçamento a revisar / aprovado pelo dono → `ESTIMATE_CREATED` / `ESTIMATE_FINALIZED`.
- Vínculo solicitado / aceito / recusado / revogado → família `MECHANIC_LINK_*` (destinatário = contraparte, alinhado ao fluxo ADR 0004).

### Resolução de destinatários

1. O orquestrador de domínio resolve ids a partir de `recipientRule` + contexto (vínculo, veículo, grants).
2. Aplica `excludeActorFromRecipients` — **sempre**.
3. Para cada destinatário restante: consulta `isInAppEnabled` / `isPushEnabled`, persiste via `NotificationsService.create` e dispara push (ATP-64) se habilitado e houver tokens.

`other_vehicle_party`:

- ator = dono do veículo → notificar mecânicos com concessão **não revogada** e vínculo `ACTIVE`;
- ator = mecânico → notificar o dono do veículo;
- se não houver contraparte elegível → não envia.

### Payload e textos

- **Caixa / push title+body:** templates PT-BR do catálogo (`resolveNotificationCopy`), com no máximo nome de exibição do ator e rótulo curto do veículo (ex.: placa). Sem documento, CNH, e-mail ou valores.
- **`data` do Expo push** (`buildPushData`): `eventType`/`type`, `notificationId`, `resourceType`, `resourceId`, `intendedRole`/`audienceRole`, `accountUserId`/`userId`. Ids opacos apenas.
- Deep link: o Mobile usa `resourceType` + `resourceId` + `intendedRole` para abrir a tela correta (task Mobile irmã).

### Preferências

`GET/PUT /v1/notifications/preferences` continua listando **todo** o catálogo para qualquer papel. Eventos que a conta nunca recebe são inofensivos se desabilitados; filtrar por papel fica como evolução.

### Fora do MVP

- Lembretes por data prevista / manutenção periódica.
- Novos `eventType`s além da tabela acima (exigem atualizar catálogo + preferências + Mobile).

## Consequências

### Positivas

- Uma fonte tipada para ATP-64 e produtores (links, manutenções, orçamentos).
- Contratos da caixa (ATP-65) permanecem estáveis.
- Reduz risco LGPD na tela bloqueada.

### Custos, riscos e limitações

- Resolução de “contraparte do veículo” com vários mecânicos concedidos pode gerar N pushes; aceitável no MVP.
- Templates fixos limitam personalização até haver i18n.
- Nome de exibição do ator ainda é PII leve — usar apenas display name / name já públicos no app.

## Plano de adoção / migração

- Codificar catálogo + helpers (ATP-62) — este ADR.
- Serviço de envio (ATP-64) consome `buildPushData`, preferências e tokens (ATP-63).
- Produtores de domínio passam a emitir os `eventType`s nas mutações (tasks seguintes / mesmo epic).
- Sem migration de schema: tipos já persistidos como string na caixa.

## Referências

- Task: ATP-62 (Notion) — "Definir catálogo de eventos e regras de push para usuário e mecânico"
- Guia: [`docs/push-event-catalog.md`](../push-event-catalog.md)
- Caixa: [`docs/notifications-inbox.md`](../notifications-inbox.md) (ATP-65)
- Dispositivos: [`docs/push-devices.md`](../push-devices.md) (ATP-63)
- [ADR 0004](0004-mechanic-access-model.md), [ADR 0005](0005-user-roles-and-authorization.md), [ADR 0007](0007-user-mechanic-roles-domain-model.md)
- Código: `src/notifications/notification-catalog.ts`, `notification.constants.ts`
