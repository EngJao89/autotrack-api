# ADR 0007 — Modelo de papéis usuário/mecânico e regras de acesso (domínio)

- **Status:** Aceito
- **Data de registro:** 2026-12-07
- **Decisão original (se conhecida):** progressiva — formalizada após ATP-57 (vínculo), ATP-55 (papel) e ATP-56 (perfil profissional); a task ATP-54 pediu o registro antes da implementação e este ADR consolida o modelo adotado
- **Owners / revisores:** João Ricardo (produto/API)
- **Escopo:** Transversal
- **Fonte (se transversal):** `autotrack-api`

## Contexto e problema

Todas as contas compartilhavam o mesmo perfil (dados pessoais, veículos, reparos e manutenções isolados por proprietário). Não havia conceito de papel nem relação entre proprietário e mecânico.

A task **ATP-54** pede o registro das decisões de domínio que destravam essa separação. As perguntas abaixo eram propostas a validar; este ADR registra as **respostas adotadas** (com evidência de código e ADRs detalhados).

Detalhes de implementação e matriz de endpoints ficam nos ADRs filhos — este documento é o mapa canônico das decisões de produto/domínio.

## Restrições relevantes

- LGPD / minimização: o proprietário decide quem acessa veículos e reparos; sem enumeração de contas.
- Autorização sempre no servidor; o Mobile não é fonte da verdade.
- Contas existentes permanecem como proprietário (`USER`), sem perda de dados.
- Identidade continua no Firebase; papel e vínculo são dados de negócio locais (ADR 0001).
- Sem entidade de oficina (`Workshop`) no MVP.

## Alternativas consideradas

| Alternativa | Por que não (ou por que descartada) |
|---|---|
| Dois papéis simultâneos na mesma conta (`OWNER` + `MECHANIC` como flags independentes sem papel canônico) | O Mobile precisa de um papel de navegação; enum `USER` \| `MECHANIC` + direito de ter veículos no papel mecânico cobre o caso. |
| Custom claims Firebase como fonte do papel | Exige sync/invalidação de token; fora do MVP (ADR 0005). |
| Mecânico solicita vínculo por e-mail do dono | Expõe existência de contas; convite presencial por código evita enumeração (ADR 0004). |
| Acesso total a todos os veículos do proprietário | Viola minimização; concessão é por veículo. |
| Entidade `Workshop` (PJ) no primeiro corte | Produto de oficina à parte; MVP trata mecânico como pessoa. |

## Decisão

### 1. Uma conta tem um único papel ou pode alternar?

**Um papel canônico por vez** (`User.role`: `USER` | `MECHANIC`), com default `USER`.

- Conta `MECHANIC` **pode** possuir veículos (não é um enum que exclui ownership).
- Alternância `USER` ↔ `MECHANIC` é permitida via `PATCH /v1/users/:id` (self-service).
- `User.isMechanic` permanece como espelho de `role === MECHANIC` para compatibilidade.

Detalhe: [ADR 0005](0005-user-roles-and-authorization.md).

### 2. Mecânico é profissional autônomo, oficina (PJ) ou ambos?

**Pessoa (profissional autônomo)** no MVP.

- Não há entidade `Workshop` nem membros de oficina.
- Dados profissionais (nome de exibição, documento CPF/CNPJ, telefone, cidade, especialidades, etc.) ficam em `MechanicProfile` 1:1 opcional — não misturados no perfil pessoal.

Detalhe: [ADR 0004](0004-mechanic-access-model.md), [ADR 0006](0006-mechanic-professional-profile.md).

### 3. Como o papel é escolhido e quem pode alterá-lo? Há validação/aprovação do mecânico?

| Momento | Regra |
|---|---|
| Criação (`POST /v1/auth/bootstrap` com `created: true`) | Body opcional `{ "role": "USER" \| "MECHANIC" }`; default `USER`. |
| Re-bootstrap | `role` no body é **ignorado** (sem promoção silenciosa). |
| Depois do cadastro | Dono da conta altera via `PATCH /v1/users/:id` (`role` e/ou `isMechanic`; `role` prevalece). |
| Aprovação de terceiro para “virar mecânico” | **Não** no MVP. Qualquer conta autenticada pode assumir o papel; o acesso a dados de terceiros continua dependendo de vínculo + concessão. |

Detalhe: [ADR 0005](0005-user-roles-and-authorization.md), [`docs/auth-and-user-lifecycle.md`](../auth-and-user-lifecycle.md).

### 4. Como o mecânico passa a ver veículos e reparos de um usuário?

Fluxo de **convite por código + solicitação + aprovação do dono**:

1. Proprietário gera convite (`POST /v1/mechanic-invites`): código de uso único, validade 24 h (só o hash é persistido).
2. Mecânico solicita vínculo (`POST /v1/mechanic-links`) com o código → `PENDING` (exige papel `MECHANIC`).
3. Proprietário aprova com a lista de veículos (`…/accept`) → `ACTIVE` + concessões; ou recusa → `REVOKED`.
4. Qualquer participante pode revogar; concessões e vínculo encerrado permanecem no histórico.

Não há vínculo por e-mail, QR dedicado (o código pode ser exibido/compartilhado pelo app) nem criação unilateral de reparo em veículo alheio sem concessão.

Detalhe: [ADR 0004](0004-mechanic-access-model.md).

### 5. Escopo de acesso do mecânico e revogação

Acesso a um veículo: **dono** ou mecânico com vínculo `ACTIVE` e concessão não revogada (`vehicleAccessWhere`).

| Ação | Dono | Mecânico com concessão |
|---|---|---|
| Ver veículo / listar manutenções e orçamentos | ✅ | ✅ |
| Editar / excluir veículo | ✅ | ❌ |
| Criar e editar manutenções | ✅ | ✅ (auditado) |
| Excluir manutenção | ✅ | ❌ (`OWNER_ONLY`) |
| Criar e editar conteúdo de orçamento (DRAFT) | ✅ | ✅ (auditado) |
| Alterar status / excluir orçamento | ✅ | ❌ (`OWNER_ONLY`) |
| Gerir vínculos e concessões | ✅ | ❌ |
| Revogar vínculo | ✅ | ✅ |

Revogação corta o acesso imediatamente; não apaga histórico de vínculo, concessões nem registros de reparo.

Detalhe: [ADR 0004](0004-mechanic-access-model.md), `src/common/access/vehicle-access.ts`.

### 6. Onde o papel é armazenado e verificado? Impacto nas contas existentes

- **Fonte da verdade:** perfil local `User.role` (PostgreSQL / Prisma).
- **Verificação:** `UserContextGuard` carrega o papel; `@Roles` + `RolesGuard` protegem rotas que exigem `MECHANIC`.
- **Firebase custom claims:** **não usados** para papel no MVP.
- **Contas existentes:** migration/backfill — default `USER`; quem já tinha `isMechanic = true` recebe `MECHANIC`. Sem perda de veículos, reparos ou manutenções.

Detalhe: [ADR 0005](0005-user-roles-and-authorization.md).

## Consequências

### Positivas

- Domínio fechado para Mobile (cadastro por papel, navegação) e API (guards + vínculo).
- Consentimento explícito e revogável; minimização por veículo.
- Contas legadas continuam como `USER` sem migração destrutiva.
- ADRs filhos podem evoluir detalhes sem reabrir o mapa de produto.

### Custos, riscos e limitações

- Self-service de papel permite `MECHANIC → USER` sem revogar vínculos automaticamente (acesso segue o grant até revogação). Endurecer se o produto exigir.
- Dois campos (`role` + `isMechanic`) até deprecar o booleano nos clientes.
- Sem rate limit no resgate de convite (backlog de hardening).
- Oficina (PJ), multi-papel simultâneo e claims Firebase ficam fora deste ADR.

## Plano de adoção / migração

N/A para este registro — o modelo já está adotado via:

- Migration `20261130150000_mechanic_access` (vínculo / grants / `isMechanic`)
- Migration `20261202120000_user_role` (`User.role`)
- Migration do perfil profissional (ATP-56 / ADR 0006)

Mobile consome `role` via bootstrap / `GET /v1/users/me` e os endpoints de vínculo.

## Referências

- Task: **ATP-54** (Notion) — "Definir modelo de papéis usuário/mecânico e regras de acesso"
- Implementações: ATP-57 (vínculo), ATP-55 (papel), ATP-56 (perfil profissional)
- [ADR 0004 — Vínculo e acesso](0004-mechanic-access-model.md)
- [ADR 0005 — Papéis e autorização](0005-user-roles-and-authorization.md)
- [ADR 0006 — Perfil profissional](0006-mechanic-professional-profile.md)
- [ADR 0001 — Identidade Firebase](0001-firebase-identity-and-local-profile.md)
- Código: `src/common/roles/`, `src/common/access/vehicle-access.ts`, `src/mechanic-links/`, `src/mechanic-profiles/`
