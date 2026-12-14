# Autotrack API

[![CI](https://github.com/EngJao89/autotrack-api/actions/workflows/ci.yml/badge.svg)](https://github.com/EngJao89/autotrack-api/actions/workflows/ci.yml)

API REST em **NestJS** + **TypeScript** para um sistema de rastreamento veicular. Projeto de portfólio focado em boas práticas de arquitetura, tipagem e versionamento.

> Status atual: Prisma + PostgreSQL; Auth Firebase; Vehicles/Maintenance; validação/erros padronizados; health check; pronto para demo no Render.

Decisões de arquitetura (ADRs): [`docs/adr/`](docs/adr/README.md).  
Fronteira de integração API ↔ Mobile (ATP-13): [`docs/api-mobile-boundary.md`](docs/api-mobile-boundary.md).  
Contratos REST e estratégia de dados (ATP-2): [`docs/api-contracts-and-data-strategy.md`](docs/api-contracts-and-data-strategy.md).

## Stack

| Tecnologia | Uso |
|---|---|
| NestJS 12 | Framework HTTP e organização modular |
| TypeScript | Tipagem estática |
| Firebase Admin | Validação de ID Tokens (Auth) |
| Swagger/OpenAPI | Documentação da API (`/api/docs`) |
| Prisma 7 | ORM e migrations |
| PostgreSQL 16 | Banco relacional (Docker / managed) |
| NestJS Terminus | Health checks |
| Render | Deploy de demonstração (Web Service) |
| Jest + Supertest | Testes unitários e e2e |
| Oxlint + Prettier | Lint e formatação |
| GitHub Actions | Integração contínua |
| Commitizen | Commits no padrão Conventional Commits |

## Pré-requisitos

- Node.js 24+ (recomendado; mínimo 24.9 para os testes com Jest + ESM)
- npm
- Docker + Docker Compose

## Como rodar

```bash
# instalar dependências (também executa prisma generate via postinstall)
npm install

# copiar variáveis de ambiente
cp .env.example .env

# subir PostgreSQL (+ API, se preferir via Docker)
docker compose up -d --build

# aplicar migrations no PostgreSQL
npx prisma migrate dev

# desenvolvimento local (host)
npm run start:dev

# build de produção
npm run build
npm run start:prod
```

A API sobe em `http://localhost:3333` por padrão (`PORT` / `API_PORT` no `.env`).

Rotas versionadas usam o prefixo **`/v1`** (ex.: `GET /v1/health`).

## Health check

`GET /v1/health` valida a API e a conectividade com o PostgreSQL (sem alterar dados de negócio).

```bash
curl http://localhost:3333/v1/health
```

Resposta saudável (HTTP 200):

```json
{
  "status": "ok",
  "info": {
    "database": {
      "status": "up"
    }
  },
  "error": {},
  "details": {
    "database": {
      "status": "up"
    }
  }
}
```

Se o banco estiver indisponível, a API responde **HTTP 503** com `status: "error"` e o indicador `database` em `down`. O endpoint também aparece no Swagger em `/api/docs`.

## Validação e erros (contrato)

A API usa `ValidationPipe` global com:

- `transform: true` — conversão controlada de tipos
- `whitelist: true` — remove propriedades não declaradas no DTO
- `forbidNonWhitelisted: true` — rejeita campos extras com HTTP 400

DTOs de User, Vehicle e Maintenance usam `class-validator` + decorators Swagger. Campos como `id`, `userId`, `vehicleId`, `createdAt` e `updatedAt` não entram nos payloads de criação/atualização.

Todas as respostas de erro seguem:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Request validation failed",
  "errors": [
    {
      "field": "email",
      "messages": ["email must be an email"]
    }
  ],
  "requestId": "9f3c2b1a-4d5e-6789-abcd-ef0123456789"
}
```

Códigos estáveis principais: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `ROLE_REQUIRED`, `NOT_FOUND`, `CONFLICT`, `INTERNAL_ERROR` (+ códigos Auth `AUTH_TOKEN_*`).

- Header `X-Request-Id` é aceito; se ausente, a API gera um UUID e devolve no response header
- Erros `500` são genéricos para o client; detalhes técnicos ficam só nos logs (sem stack/SQL/tokens)

## Auth (Firebase)

A API **não** armazena senha nem emite JWT próprio. O app Expo autentica no Firebase (Google ou e-mail/senha) e envia o ID Token:

```http
Authorization: Bearer <firebase-id-token>
```

Provedores e políticas: [`docs/firebase-providers.md`](docs/firebase-providers.md) · [`docs/auth-and-user-lifecycle.md`](docs/auth-and-user-lifecycle.md).

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/v1/auth/me` | Claims do token (`firebaseUid`, `email`, `emailVerified`) + `localUserId` se já vinculado |
| `POST` | `/v1/auth/bootstrap` | Cria ou sincroniza o perfil local pelo `firebaseUid` do token (body opcional: `role` só na criação) |

Variáveis no `.env` (service account; nunca versionar valores reais):

```bash
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
# Bucket do Firebase Storage para fotos de perfil (ATP-52), ex.: <project-id>.firebasestorage.app
FIREBASE_STORAGE_BUCKET=
```

Se a private key vier com quebras de linha, mantenha-as escapadas como `\n` no `.env`.

```bash
# token ausente → 401 AUTH_TOKEN_MISSING
curl http://localhost:3333/v1/auth/me

# token válido → 200
curl http://localhost:3333/v1/auth/me \
  -H "Authorization: Bearer <firebase-id-token>"

# primeira autenticação → cria perfil local
curl -X POST http://localhost:3333/v1/auth/bootstrap \
  -H "Authorization: Bearer <firebase-id-token>"
```

Respostas de erro (sem token, stack ou detalhes internos):

```json
{
  "statusCode": 401,
  "code": "AUTH_TOKEN_MISSING",
  "message": "Authentication token is required"
}
```

```json
{
  "statusCode": 401,
  "code": "AUTH_TOKEN_INVALID",
  "message": "Authentication token is invalid or expired"
}
```

No Swagger (`/api/docs`), use o botão **Authorize** e cole o Firebase ID Token.

Para proteger outros endpoints: `@UseGuards(AuthGuard)` + `@ApiBearerAuth('bearer')` e, se precisar do usuário, `@CurrentUser()`.

## Users

Perfil local (sem senha), vinculado por `firebaseUid`. Decisões: [`docs/auth-and-user-lifecycle.md`](docs/auth-and-user-lifecycle.md).

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| `POST` | `/v1/auth/bootstrap` | Bearer | Cria/sincroniza perfil a partir do Firebase; `role` opcional só na criação (default `USER`) |
| `GET` | `/v1/users/me` | Bearer | Perfil local do token (`role`, `isMechanic`, sem `firebaseUid`; `404` se não bootstrapped) |
| `POST` | `/v1/users` | — | Bootstrap local/dev (`email` obrigatório, `name` opcional) |
| `GET` | `/v1/users/:id` | Bearer ou `X-User-Id` | Perfil do próprio usuário (`403` para outro id) |
| `PUT` | `/v1/users/:id` | Bearer ou `X-User-Id` | Substitui perfil mutável (omitidos → `null`) |
| `PATCH` | `/v1/users/:id` | Bearer ou `X-User-Id` | Atualização parcial |
| `DELETE` | `/v1/users/:id` | Bearer ou `X-User-Id` | Exclusão física (+ cascade de veículos e remoção da foto) |
| `PUT` | `/v1/users/:id/photo` | Bearer ou `X-User-Id` | Envia/substitui a foto de perfil (`multipart/form-data`, campo `file`, JPEG/PNG/WEBP até 5 MB) |
| `DELETE` | `/v1/users/:id/photo` | Bearer ou `X-User-Id` | Remove a foto de perfil (idempotente) |
| `POST` | `/v1/mechanic-profiles` | Bearer ou `X-User-Id` | Mecânico cria perfil profissional (`409` se já existe; `403` ROLE_REQUIRED para `USER`) |
| `GET` | `/v1/mechanic-profiles/me` | Bearer ou `X-User-Id` | Próprio perfil profissional completo (`404` se ainda não criou) |
| `PATCH` | `/v1/mechanic-profiles/me` | Bearer ou `X-User-Id` | Atualiza o próprio perfil profissional (parcial; `null` limpa) |
| `GET` | `/v1/mechanic-profiles/:userId` | Bearer ou `X-User-Id` | Self → completo; owner com vínculo `ACTIVE` → público (sem documento); demais → `404` |
| `POST` | `/v1/mechanic-invites` | Bearer ou `X-User-Id` | Proprietário gera código de convite (24 h, uso único) |
| `POST` | `/v1/mechanic-links` | Bearer ou `X-User-Id` | Mecânico (`role: MECHANIC`) solicita vínculo com o código → `PENDING` (`403` ROLE_REQUIRED caso contrário) |
| `GET` | `/v1/mechanic-links` | Bearer ou `X-User-Id` | Vínculos em que o usuário é proprietário ou mecânico (`?status=`) |
| `GET` | `/v1/mechanic-links/:id` | Bearer ou `X-User-Id` | Detalhe de um vínculo (somente participantes) |
| `POST` | `/v1/mechanic-links/:id/accept` | Bearer ou `X-User-Id` | Proprietário aprova e concede `vehicleIds` → `ACTIVE` |
| `POST` | `/v1/mechanic-links/:id/reject` | Bearer ou `X-User-Id` | Proprietário recusa pendente → `REVOKED` |
| `POST` | `/v1/mechanic-links/:id/revoke` | Bearer ou `X-User-Id` | Qualquer participante encerra → `REVOKED` (histórico mantido) |
| `POST` | `/v1/mechanic-links/:id/vehicles` | Bearer ou `X-User-Id` | Proprietário concede mais veículos em vínculo ativo |
| `DELETE` | `/v1/mechanic-links/:id/vehicles/:vehicleId` | Bearer ou `X-User-Id` | Proprietário retira a concessão de um veículo |
| `GET` | `/v1/vehicles/shared` | Bearer ou `X-User-Id` | Veículos compartilhados comigo como mecânico |

Campos de perfil pessoal: `name`, `cnh`, `document`, `documentType` (`CPF`/`CNPJ`), `phone`.

Perfil profissional do mecânico (ATP-56 / ADR 0006), distinto do pessoal: `displayName`, `document`/`documentType`, `phone`, `city`, `serviceAddress`, `specialties[]`, `description`. Documento profissional é privado (só self); o proprietário com vínculo `ACTIVE` vê a visão pública.

```bash
# criar
curl -X POST http://localhost:3333/v1/users \
  -H 'Content-Type: application/json' \
  -d '{"email":"user@example.com","name":"Example User"}'

# substituir perfil (somente o próprio id)
curl -X PUT http://localhost:3333/v1/users/<id> \
  -H 'Content-Type: application/json' \
  -H "X-User-Id: <id>" \
  -d '{"name":"Nome do usuário","document":"52998224725","documentType":"CPF","phone":"+5511999999999","cnh":"10000000091"}'

# patch
curl -X PATCH http://localhost:3333/v1/users/<id> \
  -H 'Content-Type: application/json' \
  -H "X-User-Id: <id>" \
  -d '{"phone":"+5511987654321"}'
```

- `firebaseUid` único (somente leitura na API; preenchido no bootstrap)
- Papel (`role`: `USER` | `MECHANIC`, default `USER`); `isMechanic` espelha `role === MECHANIC` (ATP-55)
- Escolha de papel na criação: body `{ "role": "MECHANIC" }` em `POST /v1/auth/bootstrap` (ignorado se a conta já existe); depois, `PATCH /v1/users/:id`
- E-mail único; `document` e `cnh` únicos quando preenchidos; `phone` não é único
- Documentos/CNH/telefone são normalizados (só dígitos / E.164) e validados
- `password` / `firebaseUid` em body / secrets são rejeitados
- Outro usuário → `403`; sem contexto → `401`; não encontrado → `404`
- Colisão de e-mail com outra identidade Firebase → `409`
- `DELETE` remove veículos/manutenções relacionados por CASCADE

## Vehicles

CRUD de veículos do usuário autenticado (ownership obrigatório). Relação `User 1:N Vehicle`.

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/v1/vehicles` | Cria veículo |
| `GET` | `/v1/vehicles` | Lista só os veículos do usuário atual |
| `GET` | `/v1/vehicles/:id` | Busca por id (somente se for dono) |
| `PATCH` | `/v1/vehicles/:id` | Atualiza (não altera `userId`) |
| `DELETE` | `/v1/vehicles/:id` | Remove (cascade em manutenções) |

Campos do contrato de criação:

```json
{
  "brand": "Toyota",
  "model": "Corolla",
  "version": "XEi 2.0",
  "year": 2022,
  "licensePlate": "ABC1D23",
  "color": "Prata",
  "fuelType": "flex",
  "odometerKm": 45000
}
```

`brand`, `model` e `year` são obrigatórios. `year` aceita inteiros de `1900` até `anoAtual + 1`. `odometerKm`, quando enviado, não pode ser negativo. O client **não** pode enviar `id`, `userId`, `createdAt` ou `updatedAt`.

### Adapter local de `userId` (somente desenvolvimento)

Enquanto o vínculo final Auth→User de produção não está fechado neste módulo, o ownership usa o header:

```http
X-User-Id: <id-de-um-User-existente>
```

- Habilitado por padrão quando `NODE_ENV !== production`
- **Sempre desabilitado em production**
- Pode forçar off com `LOCAL_USER_ID_HEADER_ENABLED=false`

```bash
# 1) criar usuário
USER_ID=$(curl -s -X POST http://localhost:3333/v1/users \
  -H 'Content-Type: application/json' \
  -d '{"email":"driver@example.com","name":"Driver"}' | jq -r .id)

# 2) criar veículo
curl -X POST http://localhost:3333/v1/vehicles \
  -H "Content-Type: application/json" \
  -H "X-User-Id: $USER_ID" \
  -d '{"brand":"Toyota","model":"Corolla","year":2022,"licensePlate":"ABC1D23"}'

# 3) listar
curl http://localhost:3333/v1/vehicles -H "X-User-Id: $USER_ID"
```

Acesso a veículo de outro usuário → `404 Vehicle not found` (sem vazar existência).

## Maintenance

Histórico de manutenções por veículo (`Vehicle 1:N Maintenance`). O acesso deriva do dono do veículo (mesmo adapter `X-User-Id`).

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/v1/vehicles/:vehicleId/maintenances` | Cria manutenção |
| `GET` | `/v1/vehicles/:vehicleId/maintenances` | Lista histórico (mais recente → mais antiga) |
| `GET` | `/v1/maintenances/:id` | Busca por id |
| `PATCH` | `/v1/maintenances/:id` | Atualiza (não altera `vehicleId`) |
| `DELETE` | `/v1/maintenances/:id` | Remove |

Contrato de criação:

```json
{
  "type": "Troca de óleo",
  "description": "Troca de óleo e filtro",
  "serviceDate": "2026-10-03T00:00:00.000Z",
  "odometerKm": 45000,
  "costCents": 18990,
  "workshopName": "Oficina AutoTrack",
  "notes": "Próxima troca em 10.000 km"
}
```

- `type` e `serviceDate` são obrigatórios
- `type` aceita: `Preventiva`, `Corretiva`, `Revisão`, `Troca de óleo`, `Pneus`, `Freios`, `Elétrica`, `Outro`
- `costCents` é inteiro em centavos (`>= 0`) para evitar float
- `odometerKm`, quando enviado, não pode ser negativo
- O client **não** envia `id`, `vehicleId`, `createdAt` ou `updatedAt` (`vehicleId` vem da rota)

Filtros na listagem:

| Query | Descrição |
|---|---|
| `type` | Tipo de manutenção |
| `startDate` / `endDate` | Período em `serviceDate` (ISO-8601) |
| `odometerMin` / `odometerMax` | Faixa de quilometragem |

```bash
curl -X POST "http://localhost:3333/v1/vehicles/$VEHICLE_ID/maintenances" \
  -H "Content-Type: application/json" \
  -H "X-User-Id: $USER_ID" \
  -d '{"type":"Troca de óleo","serviceDate":"2026-10-03T00:00:00.000Z","costCents":18990}'

curl "http://localhost:3333/v1/vehicles/$VEHICLE_ID/maintenances?type=Troca%20de%20%C3%B3leo&startDate=2026-01-01T00:00:00.000Z" \
  -H "X-User-Id: $USER_ID"
```

Veículo/manutenção inexistente ou de outro usuário → `404`.

## Estimates (orçamento de reparo)

Estimativa de custo vinculada ao veículo (`Vehicle 1:N RepairEstimate 1:N RepairEstimateItem`). Domínio **separado** de Maintenance — não cria manutenção e não usa `costCents` ([ATP-38](./docs/repair-estimates-model.md)).

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/v1/vehicles/:vehicleId/estimates` | Cria orçamento (`DRAFT`) |
| `GET` | `/v1/vehicles/:vehicleId/estimates` | Lista do veículo |
| `GET` | `/v1/estimates` | Lista do usuário (`?vehicleId=&status=`) |
| `GET` | `/v1/estimates/:id` | Detalhe com itens |
| `PATCH` | `/v1/estimates/:id` | Edita conteúdo (só `DRAFT`) ou status |
| `DELETE` | `/v1/estimates/:id` | Remove (hard delete) |

```json
{
  "title": "Troca de embreagem",
  "description": "Orçamento oficina centro",
  "items": [
    { "description": "Kit embreagem", "category": "PART", "quantity": 1, "unitPriceCents": 89000 },
    { "description": "Mão de obra", "category": "LABOR", "quantity": 1, "unitPriceCents": 35000 }
  ]
}
```

- `totalCents` é calculado no backend (`sum(quantity * unitPriceCents)`); total do client é ignorado
- Moeda MVP: `BRL`; quantidade inteira ≥ 1; `unitPriceCents` ≥ 0
- Status: `DRAFT` → `FINALIZED` \| `ARCHIVED`; `FINALIZED` → `DRAFT` \| `ARCHIVED`
- Remoção do veículo faz cascade nos orçamentos

```bash
curl -X POST "http://localhost:3333/v1/vehicles/$VEHICLE_ID/estimates" \
  -H "Content-Type: application/json" \
  -H "X-User-Id: $USER_ID" \
  -d '{"title":"Troca de embreagem","items":[{"description":"Kit","category":"PART","quantity":1,"unitPriceCents":89000}]}'
```

## Devices (push)

Registro de dispositivos Expo para receber push (ATP-63). Somente o ator autenticado gerencia os próprios dispositivos; o `userId` nunca vem do body. Modelo: [`docs/push-devices.md`](docs/push-devices.md).

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| `PUT` | `/v1/devices` | Bearer ou `X-User-Id` | Registra/atualiza (idempotente por `pushToken`); reatribui se o token pertencia a outra conta |
| `GET` | `/v1/devices` | Bearer ou `X-User-Id` | Lista dispositivos **ativos** do usuário |
| `POST` | `/v1/devices/unregister` | Bearer ou `X-User-Id` | Desativa por `pushToken` e/ou `deviceId` (logout) |
| `DELETE` | `/v1/devices/:id` | Bearer ou `X-User-Id` | Desativa pelo id (`404` se não for do usuário) |

Body de registro: `{ "pushToken": "ExponentPushToken[…]", "platform": "IOS"|"ANDROID"|"WEB", "deviceId?": "…" }`.

- Máximo **10** dispositivos ativos por usuário (`DEVICE_LIMIT_EXCEEDED`)
- Token inválido → `400` `INVALID_PUSH_TOKEN`
- Logout e exclusão de conta removem/desativam dispositivos; exclusão da conta usa CASCADE
- Helpers internos para ATP-64: `listActiveTokens`, `deactivateInvalidTokens`, `purgeInactive`

```bash
curl -X PUT http://localhost:3333/v1/devices \
  -H "Content-Type: application/json" -H "X-User-Id: $USER_ID" \
  -d '{"pushToken":"ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]","platform":"ANDROID","deviceId":"install-1"}'
curl http://localhost:3333/v1/devices -H "X-User-Id: $USER_ID"
curl -X POST http://localhost:3333/v1/devices/unregister \
  -H "Content-Type: application/json" -H "X-User-Id: $USER_ID" \
  -d '{"pushToken":"ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"}'
```

## Notifications (caixa in-app)

Histórico persistido para o app (ATP-65), independente do push chegar. Somente o dono acessa. Produzidas pelo serviço de envio (ATP-64); este módulo expõe leitura, leitura/marcado e preferências. Modelo: [`docs/notifications-inbox.md`](docs/notifications-inbox.md). Catálogo de eventos e regras de destinatário (ATP-62): [`docs/push-event-catalog.md`](docs/push-event-catalog.md) / [ADR 0008](docs/adr/0008-push-event-catalog.md).

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| `GET` | `/v1/notifications` | Bearer ou `X-User-Id` | Lista (mais recente primeiro); `?limit=&cursor=&unreadOnly=` |
| `GET` | `/v1/notifications/unread-count` | Bearer ou `X-User-Id` | Contador de não lidas |
| `POST` | `/v1/notifications/read-all` | Bearer ou `X-User-Id` | Marca todas como lidas |
| `PATCH` | `/v1/notifications/:id/read` | Bearer ou `X-User-Id` | Marca uma como lida (`404` se não for do usuário) |
| `GET` | `/v1/notifications/preferences` | Bearer ou `X-User-Id` | Preferências por tipo (defaults do catálogo) |
| `PUT` | `/v1/notifications/preferences` | Bearer ou `X-User-Id` | Upsert de preferências (`inAppEnabled` / `pushEnabled`) |

Resposta da lista: `{ items, nextCursor }` com `type`, `title`, `body`, `resource`, `createdAt`, `readAt` — sem `actorId` / `idempotencyKey` / `userId`.

- Paginação por **cursor** estável (`createdAt` + `id`); `limit` default 20, máx. 50
- Preferência `inAppEnabled: false` impede persistir na caixa; `pushEnabled` é consultado pelo envio
- Exclusão da conta remove notificações e preferências (CASCADE); não apaga dados de negócio
- Retenção da caixa: 90 dias (`purgeExpired`)

```bash
curl "http://localhost:3333/v1/notifications?limit=20" -H "X-User-Id: $USER_ID"
curl "http://localhost:3333/v1/notifications/unread-count" -H "X-User-Id: $USER_ID"
curl -X PATCH "http://localhost:3333/v1/notifications/$NOTIF_ID/read" -H "X-User-Id: $USER_ID"
curl -X PUT "http://localhost:3333/v1/notifications/preferences" \
  -H "Content-Type: application/json" -H "X-User-Id: $USER_ID" \
  -d '{"items":[{"eventType":"ESTIMATE_CREATED","inAppEnabled":true,"pushEnabled":false}]}'
```

## Documentação OpenAPI (Swagger)

A UI do Swagger fica em:

- Local: [http://localhost:3333/api/docs](http://localhost:3333/api/docs)

Documento OpenAPI em JSON (para geradores / inspeção):

- Local: [http://localhost:3333/api/docs-json](http://localhost:3333/api/docs-json)

Controle por ambiente:

- Habilitada por padrão quando `NODE_ENV !== production`
- Force com `SWAGGER_ENABLED=true` ou `false` no `.env`

Tags de domínio já registradas: `Auth`, `Users`, `Vehicles`, `Maintenance`, `Notifications`, `Devices` (+ `Health`).

Plano para tipos/cliente TypeScript no mobile (ATP-12): [`docs/openapi-client-plan.md`](./docs/openapi-client-plan.md). Ainda **não** há gerador instalado nem client versionado.

```bash
npm run start:dev
# abra http://localhost:3333/api/docs
# JSON: http://localhost:3333/api/docs-json
```

## Docker Compose (API + PostgreSQL)

Ambiente local com **NestJS em modo watch** e **PostgreSQL**. Credenciais e portas vêm do `.env` (use `.env.example` como base). O arquivo `.env` não é versionado.

```bash
# iniciar API + Postgres
docker compose up -d --build

# status (aguardar postgres healthy e api up)
docker compose ps

# logs da API
docker compose logs -f api

# logs do Postgres
docker compose logs -f postgres

# parar
docker compose down
```

- API: `http://localhost:3333` (ajuste `PORT` no `.env`)
- Swagger: `http://localhost:3333/api/docs`
- Health: `http://localhost:3333/v1/health`
- Postgres no host: porta `5433` → `5432` do container (ajuste `POSTGRES_PORT` se necessário)

Teste rápido do banco:

```bash
docker compose exec postgres psql -U autotrack -d autotrack -c 'SELECT 1;'
```

> O volume `postgres_data` persiste os dados do Postgres entre `up`/`down`.  
> No Compose, a API usa `DATABASE_URL` apontando para o serviço `postgres`.

## Banco de dados (Prisma + PostgreSQL)

O Prisma usa **PostgreSQL** via `DATABASE_URL` (veja `.env.example`).

### Models iniciais

- `User` → possui vários `Vehicle`
- `Vehicle` → possui várias `Maintenance`
- Relacionamentos com FK e `onDelete: Cascade`

### Comandos úteis

```bash
# criar/aplicar migrations em desenvolvimento
npx prisma migrate dev

# gerar o Prisma Client
npx prisma generate

# abrir o Prisma Studio (UI para inspecionar dados)
npx prisma studio
```

Scripts npm equivalentes: `npm run prisma:migrate`, `npm run prisma:generate`, `npm run prisma:studio`.

> Não use SQLite em ambientes online: o filesystem do Render é efêmero.

## Deploy no Render (demo)

Blueprint versionado em `render.yaml`.

### Configuração do Web Service

| Campo | Valor |
|---|---|
| Runtime | Node |
| Branch | `master` (ou branch de deploy aprovada) |
| Build Command | `npm ci && npx prisma migrate deploy && npm run build` |
| Start Command | `npm run start:render` (`scripts/render-start.mjs`: migrate deploy + heal + boot) |
| Health Check Path | `/v1/health` |

A API escuta em `0.0.0.0` e usa `process.env.PORT` (fornecido pelo Render).

> **Importante:** o Start Command no dashboard **precisa** ser `npm run start:render`. Se estiver só `node dist/main` / `npm run start:prod`, o banco fica sem tabelas e o bootstrap falha com `The table 'public.User' does not exist`. `GET /v1/health` pode continuar `ok` (só testa conexão, não o schema).

### Variáveis de ambiente (somente no dashboard)

- `DATABASE_URL` — PostgreSQL gerenciado (Render Postgres, Neon ou Supabase). Preferir `?sslmode=require`
- `NODE_ENV=production`
- `SWAGGER_ENABLED=true` (demo/portfólio)
- `PGSSL=true` (recomendado em managed Postgres)
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` — service account do Firebase (rotas protegidas)
- `FIREBASE_STORAGE_BUCKET` — bucket do Firebase Storage para fotos de perfil (obrigatório só para `PUT/DELETE /v1/users/:id/photo`)

Não versionar secrets. Após o primeiro deploy, valide:

```bash
curl https://<seu-servico>.onrender.com/v1/health
# Swagger: https://<seu-servico>.onrender.com/api/docs
```

Se o log do Postgres mostrar `relation "public.User" does not exist`:

1. Confirme `DATABASE_URL` apontando para o Postgres gerenciado (não localhost).
2. Confirme Start Command = `npm run start:render`.
3. **Correção imediata (Shell do serviço web no Render):**
   ```bash
   npx prisma migrate status
   npx prisma migrate reset --force --skip-seed
   ```
   (demo/banco vazio: recria as tabelas. Se `migrate deploy` sozinho já bastar, use só ele.)
4. Depois: **Manual Deploy → Clear build cache & deploy** para o start script novo passar a auto-heal esse drift.

> Plano free pode suspender o serviço por inatividade (cold start no primeiro request).

### URL pública

_Atualize este campo após o primeiro deploy bem-sucedido:_

- Demo: `https://autotrack-api-5r68.onrender.com`

## Integração contínua

A cada push e pull request nas branches `main`/`master`, o GitHub Actions executa:

1. Instalação determinística (`npm ci` + `prisma generate`)
2. Application das migrations (`prisma migrate deploy`)
3. Lint
4. Typecheck
5. Testes unitários e e2e
6. Build

Comandos locais equivalentes:

```bash
npm ci
npx prisma migrate deploy
npm run lint
npm run typecheck
npm run test:all
npm run build
```

## Testes (unitários + E2E)

Estratégia documentada em [`docs/testing.md`](docs/testing.md).

| Camada | Ferramenta | Escopo |
|---|---|---|
| Unitários | Jest (`*.spec.ts` em `src/`) | Services, guards, validators — Prisma/Firebase mockados |
| E2E | Jest + Supertest (`test/*.e2e-spec.ts`) | HTTP real, pipes, guards, DB isolado |

Após a migração para PostgreSQL, o E2E usa um **banco dedicado** `autotrack_e2e` (não o DB de desenvolvimento). Configure com `E2E_DATABASE_URL` se necessário.

```bash
# Postgres local (Compose) precisa estar up
docker compose up -d postgres

# unitários
npm run test
npm run test:watch
npm run test:cov

# e2e (cria/migra autotrack_e2e automaticamente)
npm run test:e2e

# tudo em sequência
npm run test:all
```

Estrutura:

```text
src/**/*.spec.ts          # unitários
test/
├── helpers/              # create-test-app, database, auth mock, global-setup
├── fixtures/             # users, vehicles, maintenances
├── *.e2e-spec.ts
└── jest-e2e.json
```

Firebase **nunca** é chamado de verdade nos testes — o verifier é mockado via `FIREBASE_TOKEN_VERIFIER`.

## Notion (tooling local de tasks)

CLI de desenvolvedor para listar tasks do board, ver detalhes/critérios de aceite e **sugerir** ou **criar** branch Git local. **Não** faz parte do runtime Nest nem expõe rotas HTTP.

Guia: [`docs/notion-task-workflow.md`](docs/notion-task-workflow.md) · convenções Notion↔GitHub: [`docs/notion-github.md`](docs/notion-github.md).

```bash
npm run notion:list
npm run notion:show -- ATP-XX
npm run notion:suggest-branch -- ATP-XX
npm run notion:create-branch -- ATP-XX   # local only; sem push / sem escrever no Notion
npm run notion:test
```

Credenciais (`NOTION_TOKEN`, `NOTION_DATABASE_ID`) só no `.env` local — documentadas em `.env.example`.

## Scripts úteis

```bash
npm run start:dev       # sobe a API em modo watch
npm run build           # compila para dist/
npm run start:prod      # sobe build local
npm run start:render    # migrate deploy + start (Render)
npm run lint            # analisa o código com Oxlint
npm run typecheck       # verifica tipagem TypeScript
npm run format          # formata com Prettier
npm run test            # testes unitários (Jest)
npm run notion:test     # testes do tooling Notion (node:test)
npm run test:e2e        # testes end-to-end (DB isolado)
npm run test:cov        # cobertura unitária
npm run test:all        # unit + notion + e2e
npm run notion:list     # lista tasks do board Notion
npm run notion:show     # detalhes + critérios de aceite
npm run prisma:migrate  # migrations de desenvolvimento
npm run prisma:generate # gera o Prisma Client
npm run prisma:studio   # abre o Prisma Studio
npm run commit          # commit assistido (Commitizen)
```

## Arquitetura

Decisões registradas em [`docs/adr/`](docs/adr/README.md) (template, processo e ADRs prioritários: Firebase/perfil local, PostgreSQL/Prisma, fronteira API/Mobile). Guia operacional da fronteira com o app: [`docs/api-mobile-boundary.md`](docs/api-mobile-boundary.md) (ATP-13). Contratos `/v1` e persistência: [`docs/api-contracts-and-data-strategy.md`](docs/api-contracts-and-data-strategy.md) (ATP-2). Demais guias em `docs/*.md` não duplicam os ADRs.

Estrutura inicial gerada pelo NestJS, com organização modular:

```text
src/
├── main.ts                 # bootstrap, prefixo /v1 e Swagger
├── config/swagger.ts       # DocumentBuilder + setup /api/docs
├── common/dto/             # schemas de erro documentados
├── health/                 # GET /v1/health
├── users/                  # POST/GET /v1/users
├── app.module.ts
├── prisma/
└── generated/prisma/
scripts/notion/             # CLI Notion → task → branch (dev tooling)
prisma/
├── schema.prisma
└── migrations/
docker-compose.yml
render.yaml                 # blueprint Render
```

À medida que o domínio evoluir, os módulos de negócio (ex.: veículos, manutenções, autenticação) devem ficar isolados em pastas próprias sob `src/`, seguindo o padrão de módulos do NestJS.

## Commits

Este repositório usa [Conventional Commits](https://www.conventionalcommits.org/) via Commitizen:

```bash
npm run commit
```

## Licença

Projeto privado / não licenciado (`UNLICENSED`).
