# ADR 0006 — Perfil profissional do mecânico

- **Status:** Proposto (implementado em ATP-56; aguarda revisão e aceite)
- **Data de registro:** 2026-12-07
- **Decisão original (se conhecida):** desconhecida (primeira definição)
- **Owners / revisores:** João Ricardo (produto/API)
- **Escopo:** Transversal
- **Fonte (se transversal):** `autotrack-api`

## Contexto e problema

O Mobile diferencia a experiência de mecânico da de proprietário. O papel `MECHANIC` (ADR 0005) e o vínculo com concessões (ADR 0004) já existem, mas faltava um **perfil profissional** distinto do perfil pessoal (`User`: nome, CNH, documento pessoal, foto).

A task ATP-56 pede dados profissionais (nome da oficina/profissional, documento CPF/CNPJ, telefone, cidade/endereço, especialidades, descrição), endpoints de self-service restritos ao mecânico e uma regra explícita de **visibilidade LGPD** para o proprietário vinculado.

## Restrições relevantes

- Contas existentes não podem ser impactadas (sem backfill obrigatório).
- Usuário com papel `USER` não cria nem acessa o perfil profissional (403).
- Autorização no servidor; o app não é fonte da verdade.
- Minimização LGPD: documento profissional não deve vazar para o proprietário.
- Sem entidade `Workshop` no MVP (ADR 0004); mecânico continua sendo pessoa.
- Fora do primeiro corte: avaliação, horários e fotos profissionais.

## Alternativas consideradas

| Alternativa | Por que não (ou por que descartada) |
|---|---|
| Colunas profissionais em `User` | Mistura perfil pessoal e profissional; dificulta nulabilidade e visibilidade seletiva. |
| Entidade `Workshop` com membros | Produto de oficina; fora do MVP (ADR 0004). |
| Embutir perfil público só em `MechanicLinkResponseDto` | Acopla contratos; endpoint dedicado permite self full vs público sem poluir o link. |
| Custom claims Firebase com dados profissionais | Exige sync/invalidação; fora do escopo. |

## Decisão

### Modelo

- Tabela `MechanicProfile` **1:1** com `User` (`userId` unique, `ON DELETE CASCADE`).
- Campos MVP (todos nullable exceto `displayName` obrigatório na criação):
  - `displayName` (2–120)
  - `document` + `documentType` (`CPF` \| `CNPJ`, digits-only, validação brasileira existente)
  - `phone` (E.164)
  - `city` (até 120)
  - `serviceAddress` (até 240)
  - `specialties` (`String[]`, máx. 10 × 1–60)
  - `description` (até 2000)
- `document` único quando presente (conflito → 409).
- Migration apenas cria a tabela; sem backfill.

### Endpoints

| Método | Rota | Regra |
|---|---|---|
| `POST` | `/v1/mechanic-profiles` | Somente `MECHANIC`; 409 se já existe |
| `GET` | `/v1/mechanic-profiles/me` | Somente `MECHANIC`; 404 se ainda não criou |
| `PATCH` | `/v1/mechanic-profiles/me` | Somente `MECHANIC`; parcial (`null` limpa); 404 se não existe |
| `GET` | `/v1/mechanic-profiles/:userId` | Self → visão completa; proprietário com vínculo `ACTIVE` → visão pública; demais → 404 |

Self-service usa `@Roles(MECHANIC)` + `RolesGuard` após `UserContextGuard`.

### Visibilidade (LGPD)

| Campo | Self (MECHANIC) | Owner com vínculo ACTIVE |
|---|---|---|
| `displayName`, `phone`, `city`, `serviceAddress`, `specialties`, `description`, `userId`, timestamps | ✅ | ✅ |
| `document`, `documentType` | ✅ | ❌ (omitidos) |

Sem vínculo `ACTIVE` ou sem perfil → **404** (não enumerar contas).

## Consequências

### Positivas

- Separação clara entre perfil pessoal e profissional.
- Contrato estável para o Mobile (self full vs público).
- Contas antigas intactas até o mecânico criar o perfil.
- Reutiliza validação de documento/telefone e o guard de papéis.

### Custos, riscos e limitações

- Dois “documentos” possíveis (pessoal em `User` e profissional em `MechanicProfile`); clientes devem tratar escopos distintos.
- Se o usuário deixar de ser `MECHANIC`, o self-service fica 403; a linha pode permanecer no banco até exclusão da conta.
- Owner só vê o perfil após vínculo `ACTIVE` (não em `PENDING`).

## Plano de adoção / migração

- Migration `…_mechanic_professional_profile`.
- Deploy: `prisma migrate deploy` antes/no start da API nova.
- Mobile: consumir `/v1/mechanic-profiles/me` após escolha de papel; owner usa `GET /:userId` no fluxo de vínculo ativo.

## Referências

- Task: ATP-56 (Notion) — "API: perfil profissional do mecânico"
- [ADR 0004 — Vínculo mecânico e acesso](0004-mechanic-access-model.md)
- [ADR 0005 — Papéis e autorização](0005-user-roles-and-authorization.md)
- Código: `src/mechanic-profiles/`, `MechanicProfile`
