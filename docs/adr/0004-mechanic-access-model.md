# ADR 0004 — Vínculo mecânico ↔ proprietário e acesso a veículos e reparos

- **Status:** Aceito
- **Data de registro:** 2026-11-30
- **Decisão original (se conhecida):** desconhecida (primeira definição); aceite formal via ATP-54 / ADR 0007 (2026-12-07)
- **Owners / revisores:** João Ricardo (produto/API)
- **Escopo:** Transversal
- **Fonte (se transversal):** `autotrack-api`

## Contexto e problema

Hoje veículos, manutenções e orçamentos de reparo são acessíveis somente pelo proprietário (`Vehicle.userId`). Um mecânico que atende o carro não tem como registrar serviço nem orçamento sem ser o dono.

A task ATP-57 pede que um mecânico atenda veículos e reparos de um proprietário, com consentimento e escopo definidos. A Notion deixava o mecanismo de vínculo (convite, código ou solicitação aprovada) para este ADR, sem presumir.

## Restrições relevantes

- **Privacidade (LGPD):** o proprietário decide quem acessa seus dados; nenhum usuário deve conseguir descobrir contas por e-mail ou id alheio.
- **Consentimento explícito:** acesso só existe após aprovação do proprietário.
- **Rastreabilidade:** registros de reparo precisam indicar quem criou e quem alterou.
- **Histórico preservado:** revogação não pode apagar dados (vínculos, concessões, registros).
- **Autorização centralizada:** o mesmo critério precisa valer para veículos, manutenções e orçamentos.
- **Sem presunção de produto:** decisões de escopo foram confirmadas pelo time antes da implementação (ver "Decisões tomadas").

## Alternativas consideradas

| Alternativa | Por que não (ou por que descartada) |
|---|---|
| Proprietário convida por **e-mail** do mecânico | Expõe a existência de contas por e-mail (enumeração) e exige que o convite chegue ao destinatário certo; o código presencial evita isso. |
| **Mecânico solicita** com o código e o proprietário aprova (escolhida) | Código prova presença/relacionamento, e a aprovação do proprietário garante consentimento. |
| Acesso **total** a todos os veículos do proprietário | Dá acesso além do necessário; viola minimização. Descartado pelo time. |
| Concessão **granular** por tipo de recurso (reparo, manutenção, orçamento) | Complexidade alta de UI e regras para o MVP. Pode evoluir a partir do modelo por veículo. |
| Entidade `Workshop` (oficina) separada | Modelo de organização de oficina é um produto à parte; o MVP trata o mecânico como pessoa. Pode evoluir. |
| Papel `OWNER`/`MECHANIC` como enum obrigatório | Um usuário pode ser proprietário e mecânico; flag `isMechanic` é mais simples e não exclui o outro papel. |

## Decisão

### Fluxo

1. **Proprietário gera convite** (`POST /v1/mechanic-invites`): código de 10 caracteres (exibido em `XXXXX-XXXXX`), **uso único**, validade de **24 h**. Só o hash SHA-256 é persistido.
2. **Mecânico solicita** (`POST /v1/mechanic-links` com o código): cria vínculo `PENDING`. Exige `isMechanic = true`. Consumo do convite é atômico.
3. **Proprietário aprova** (`POST /v1/mechanic-links/:id/accept` com `vehicleIds`): `PENDING → ACTIVE` e concede os veículos escolhidos. Recusar: `POST …/reject` (`PENDING → REVOKED`).
4. **Gestão de concessões** pelo proprietário: `POST …/vehicles` (adicionar) e `DELETE …/vehicles/:vehicleId` (retirar; o registro é mantido com `revokedAt`).
5. **Encerramento**: `POST …/revoke` por qualquer participante (`PENDING` ou `ACTIVE → REVOKED`). Corta o acesso imediatamente.

### Estados

| Estado | Significado | Transições |
|---|---|---|
| `PENDING` | Solicitado pelo mecânico, aguardando o proprietário | → `ACTIVE` (aceite), → `REVOKED` (recusa ou cancelamento) |
| `ACTIVE` | Aprovado; acesso conforme concessões | → `REVOKED` (revogação por qualquer lado) |
| `REVOKED` | Encerrado. Terminal; novo vínculo exige novo convite | — |

Regra de unicidade: no máximo **um** vínculo `PENDING` ou `ACTIVE` por par (proprietário, mecânico). Garantido por índice parcial no banco (`MechanicLink_open_pair_key`) e checagem no serviço.

### Quem acessa o quê

Acesso a um veículo (`vehicleAccessWhere`): dono do veículo **ou** mecânico com vínculo `ACTIVE` e concessão não revogada para aquele veículo.

| Ação | Dono | Mecânico com concessão |
|---|---|---|
| Ver veículo | ✅ | ✅ |
| Editar / excluir veículo | ✅ | ❌ (404) |
| Listar manutenções / orçamentos do veículo | ✅ | ✅ |
| Criar e editar manutenções | ✅ | ✅ (auditado) |
| Excluir manutenção | ✅ | ❌ (403 `OWNER_ONLY`) |
| Criar e editar conteúdo de orçamento (DRAFT) | ✅ | ✅ (auditado) |
| Alterar **status** de orçamento (finalizar, arquivar, reabrir) | ✅ | ❌ (403 `OWNER_ONLY`) |
| Excluir orçamento | ✅ | ❌ (403 `OWNER_ONLY`) |
| Gerir vínculos e concessões | ✅ | ❌ (404) |
| Ver o vínculo (detalhe) | ✅ | ✅ |

Não participantes recebem **404** em vínculos e recursos (sem vazar existência).

### Rastreabilidade e histórico

- `Maintenance` e `RepairEstimate` ganham `createdById` e `updatedById` (sem FK, para preservar o histórico mesmo se a conta for excluída).
- Vínculos guardam `requestedById`, `respondedAt`, `endedAt` e `endedById`.
- Revogação **nunca** apaga linhas: vínculo, convite usado e concessões ficam no banco.

### Perfil de mecânico

- `User.isMechanic` (default `false`), alterável via `PATCH /v1/users/:id`. **Não** faz parte do `PUT`, para que um cliente que omite o campo não o zere.
- O flag **não concede acesso sozinho**: é pré-requisito para solicitar vínculo; a aprovação do proprietário continua obrigatória.

## Consequências

### Positivas

- Consentimento explícito e revogável; acesso cortado imediatamente.
- Um único ponto de regra de acesso (`common/access/vehicle-access.ts`), reutilizado por veículos, manutenções e orçamentos.
- Histórico e auditoria preservados.

### Custos, riscos e limitações

- **Sem rate limit no resgate de convite.** Código de ~50 bits com validade de 24 h e uso único reduz o risco, mas tentativas online em massa ainda precisam de limite (ver backlog).
- **Mecânico pode criar e editar** manutenções e conteúdo de orçamento de veículos concedidos; isso é uma decisão de produto que pode precisar de revisão.
- **Concessão por veículo** não distingue tipos de recurso (ex.: só orçamento). Evolução possível sem quebrar o modelo atual.
- `createdById` / `updatedById` são ids sem FK: não há nome do autor na resposta (o cliente resolve por `GET /v1/users/:id`, se tiver acesso).
- Registros anteriores ao ATP-57 ficam com `createdById`/`updatedById` nulos.
- Exclusão de conta: vínculos e convites são removidos em cascata (LGPD); o histórico de vínculos encerrados de uma conta excluída não é retido. Revisar com a política de exclusão (ver ADR de soft-delete/anonimização no backlog).
- Mobile ainda não consome estes endpoints (fora do escopo desta API).

## Plano de adoção / migração

- Migration `20261130150000_mechanic_access`: cria `MechanicInvite`, `MechanicLink`, `MechanicVehicleGrant`, enum `MechanicLinkStatus`, colunas `isMechanic`, `createdById`, `updatedById` e o índice parcial de vínculo aberto.
- Sem backfill: todos os registros existentes continuam acessíveis apenas pelo dono.
- Rollout: aplicar `prisma migrate deploy` antes de subir a API nova (Render roda migrate no start).

## Decisões tomadas sem confirmação explícita (a revisar)

1. Código de convite com **validade de 24 h** e uso único.
2. Mecânico pode **criar e editar** manutenções e conteúdo de orçamento, mas **não** altera o status do orçamento nem exclui registros.
3. Recusa de vínculo pendente encerra o vínculo (`REVOKED`); um novo pedido exige novo convite.
4. Um vínculo `REVOKED` é terminal.

## Referências

- Task: ATP-57 (Notion) — "API: vínculo entre usuário e mecânico e acesso a veículos e reparos"
- Domínio (mapa): [ADR 0007 — Modelo de papéis e regras de acesso](0007-user-mechanic-roles-domain-model.md) (ATP-54)
- [ADR 0001 — Identidade Firebase e perfil local](0001-firebase-identity-and-local-profile.md) (identidade e ownership por `User.id`)
- [ADR 0003 — Fronteira API/Mobile e contratos](0003-api-mobile-boundary-and-contracts.md)
- Código: `src/mechanic-links/`, `src/common/access/vehicle-access.ts`, `test/mechanic-links.e2e-spec.ts`
