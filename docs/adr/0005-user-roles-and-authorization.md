# ADR 0005 — Papéis de usuário/mecânico e autorização por papel

- **Status:** Aceito
- **Data de registro:** 2026-12-02
- **Decisão original (se conhecida):** desconhecida (primeira definição formal de `role`); aceite formal via ATP-54 / ADR 0007 (2026-12-07)
- **Owners / revisores:** João Ricardo (produto/API)
- **Escopo:** Transversal
- **Fonte (se transversal):** `autotrack-api`

## Contexto e problema

O Mobile precisa escolher um papel no cadastro e roteá-lo pela API (`ATP-58`). A API já tinha o flag `User.isMechanic` (ATP-57 / ADR 0004), mas faltava:

- um **conceito canônico de papel** (`USER` | `MECHANIC`);
- escolha na **criação/bootstrap** da conta;
- um **guard/decorator reutilizável** para proteger rotas por papel;
- regra explícita de que o cliente **não promove** o papel sem a política aprovada.

O acesso a veículos/reparos continua sendo por **vínculo + concessão** (ADR 0004), não só pelo papel.

## Restrições relevantes

- Contas existentes devem continuar como **usuário** (`USER`), sem perda de dados.
- Autorização final é sempre no servidor (nunca só no app).
- Compatibilidade com clientes que já usam `isMechanic`.
- Não presumir custom claims do Firebase sem desenho de sync/invalidação.

## Alternativas consideradas

| Alternativa | Por que não (ou por que descartada) |
|---|---|
| Só `isMechanic` booleano (status quo ATP-57) | Suficiente para o vínculo, insuficiente como contrato explícito de “papel” para Mobile e guards. |
| Enum exclusivo `OWNER`/`MECHANIC` que impede um mecânico de ter veículos | Contradiz ADR 0004: um usuário pode ser proprietário e mecânico. |
| Custom claims Firebase como fonte da verdade | Exige sync e invalidação de token; fora do MVP. Papel fica no perfil local. |
| Papéis adicionais (`ADMIN`, etc.) | Fora do escopo do portfólio atual. |

## Decisão

### Modelo

- Enum Prisma `UserRole`: `USER` | `MECHANIC`.
- Campo canônico `User.role` com default `USER`.
- `User.isMechanic` permanece como **espelho** (`role === MECHANIC`) para compatibilidade; a API **sempre sincroniza** os dois ao gravar.
- Migration: adiciona `role`, backfill `MECHANIC` onde `isMechanic = true`; demais ficam `USER`.

### Quem pode escolher / mudar o papel

| Momento | Regra |
|---|---|
| `POST /v1/auth/bootstrap` (criação) | Body opcional `{ "role": "USER" \| "MECHANIC" }`. Só aplica se `created: true`. Default `USER`. |
| Re-bootstrap (conta já existe) | `role` no body é **ignorado** (sem promoção silenciosa). |
| `POST /v1/users` (dev) | `role` opcional no create. |
| `PATCH /v1/users/:id` | Dono da conta pode alterar `role` e/ou `isMechanic` (self-service aprovado). `role` prevalece se ambos vierem. |
| `PUT /v1/users/:id` | Não aceita papel (não zera ao omitir). |

Não há papéis administrativos: o cliente não pode inventar valores fora do enum (validação → 400).

### Autorização por papel

- Decorator `@Roles(...)` + `RolesGuard` (após `UserContextGuard`).
- `UserContextGuard` anexa `localUserRole` no request a partir do perfil local.
- Matriz MVP (além das regras de ownership/grant do ADR 0004):

| Rota | Papel exigido |
|---|---|
| `POST /v1/mechanic-links` (solicitar vínculo) | `MECHANIC` |
| Demais rotas autenticadas | Qualquer papel autenticado; ownership/grant decide o restante |

O serviço de vínculos mantém checagem defensiva (`MECHANIC_PROFILE_REQUIRED`) se o guard for contornado.

### Firebase claims

**Não usados** neste ADR. A fonte da verdade do papel é o perfil local (`User.role`). Clientes leem via bootstrap / `GET /v1/users/me`.

## Consequências

### Positivas

- Contrato claro (`role`) para o Mobile roteá-lo.
- Contas antigas seguem `USER` sem migração destrutiva.
- Guard reutilizável para futuras rotas.
- Compatível com `isMechanic` e com o modelo de vínculo do ADR 0004.

### Custos, riscos e limitações

- Dois campos (`role` + `isMechanic`) até deprecar o booleano nos clientes.
- Self-service via PATCH permite trocar USER ↔ MECHANIC; se o produto quiser “escolha única no cadastro”, endurecer depois.
- Sem claims Firebase: mudança de papel em outro dispositivo exige novo fetch do perfil (já previsto no Mobile).

## Plano de adoção / migração

- Migration `20261202120000_user_role`.
- Deploy: `prisma migrate deploy` antes/no start da API nova.
- Mobile: preferir `role`; `isMechanic` continua válido.

## Referências

- Task: ATP-55 (Notion) — "API: papéis de usuário e mecânico com autorização por papel"
- Domínio (mapa): [ADR 0007 — Modelo de papéis e regras de acesso](0007-user-mechanic-roles-domain-model.md) (ATP-54)
- Task relacionada: ATP-58 (Mobile — escolha de papel)
- [ADR 0004 — Vínculo mecânico e acesso](0004-mechanic-access-model.md)
- [ADR 0001 — Identidade Firebase e perfil local](0001-firebase-identity-and-local-profile.md)
- Código: `src/common/roles/`, `User.role`, `RolesGuard`, `POST /v1/auth/bootstrap`
