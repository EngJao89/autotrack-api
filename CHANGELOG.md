# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added
- Push event catalog and recipient rules (ATP-62): ADR 0008; canonical catalog in `src/notifications/notification-catalog.ts` (templates PT-BR, recipient rules, `buildPushData` / `resolveNotificationCopy` / `excludeActorFromRecipients` / `resolveIntendedRole`); guide in `docs/push-event-catalog.md`
- Push device registration (ATP-63): `PushDevice` model (Expo token, platform, deviceId, active/lastUsedAt); `PUT/GET /v1/devices`, `POST /v1/devices/unregister` (logout), `DELETE /v1/devices/:id`; token reassignment across accounts; max 10 active devices; provider invalidation + inactivity purge helpers for ATP-64; CASCADE on account delete; docs in `docs/push-devices.md`
- Notification inbox (ATP-65): `Notification` + `NotificationPreference` models; `GET /v1/notifications` (cursor pagination, newest first), `GET /v1/notifications/unread-count`, `PATCH /v1/notifications/:id/read`, `POST /v1/notifications/read-all`, `GET/PUT /v1/notifications/preferences` (catalog defaults); owner-only access; CASCADE on account delete; 90-day retention helper; docs in `docs/notifications-inbox.md`
- Domain model ADR for user/mechanic roles and access rules (`docs/adr/0007-user-mechanic-roles-domain-model.md`); accepts ADRs 0004 and 0005 with evidence from ATP-55/57 ([ATP-54])
- Mechanic professional profile (ATP-56): `MechanicProfile` 1:1 with `User` (`displayName`, document CPF/CNPJ, phone, city, serviceAddress, specialties, description); `POST/GET/PATCH /v1/mechanic-profiles` self-service for `MECHANIC` only (`403` ROLE_REQUIRED for `USER`); `GET /v1/mechanic-profiles/:userId` returns full view to self and public view (no document) to owners with an ACTIVE link; model in `docs/adr/0006-mechanic-professional-profile.md` (Proposed)
- User roles (ATP-55): `User.role` (`USER` | `MECHANIC`, default `USER`), optional `role` on bootstrap/create (applied only on create), `@Roles` + `RolesGuard` on `POST /v1/mechanic-links`, profile responses expose `role` (kept in sync with `isMechanic`). Model in `docs/adr/0005-user-roles-and-authorization.md` (Accepted)

### Changed
- `GET /v1/users/me` and `GET /v1/users/:id` return `UserProfileResponseDto` without the internal `firebaseUid`; `GET /v1/users/:id` now requires auth (Bearer or local `X-User-Id`) and only returns the caller's own profile (`403` otherwise) (ATP-49)

### Fixed
- Heal Render schema drift on start when `public.User` is missing despite migrate history (`scripts/render-start.mjs`); document Shell `migrate reset` recovery ([ATP-43], follows [ATP-42])
- Ensure Render deploy applies Prisma migrations (`migrate deploy` on build + start) and document recovery when `public.User` is missing ([ATP-42])
- Reject misconfigured `FIREBASE_PROJECT_ID` (numeric / mismatched service-account project) at Admin init so Bearer verification no longer fails every login with `AUTH_TOKEN_INVALID` ([ATP-41])

### Added
- Mechanic access (ATP-57): owner-generated single-use invite codes (24 h), mechanic link requests (`PENDING`) approved by the owner with per-vehicle grants (`ACTIVE`), reject/revoke with preserved history, `/v1/mechanic-links/*`, `GET /v1/vehicles/shared`, `User.isMechanic`, and `createdById`/`updatedById` audit on maintenances and repair estimates. Vehicle, maintenance and estimate access now follows one rule (`common/access/vehicle-access.ts`); mechanics cannot delete records or change estimate status. Model in `docs/adr/0004-mechanic-access-model.md` (Accepted)
- User profile photo (ATP-52): `PUT /v1/users/:id/photo` (multipart, JPEG/PNG/WEBP up to 5 MB, type validated by magic bytes) and `DELETE /v1/users/:id/photo`; `photoUrl` (signed, 1 h) on the profile; photo object removed on replace and on account deletion; Firebase Storage adapter behind a `UserPhotoStorage` port (`FIREBASE_STORAGE_BUCKET`)
- Repair estimates (`RepairEstimate` + items) linked to vehicles, server-side totals, status transitions (`DRAFT` / `FINALIZED` / `ARCHIVED`), ownership, and model docs (`docs/repair-estimates-model.md`) ([ATP-38])
- Maintenance kanban `status` (`TODO` | `IN_PROGRESS` | `DONE`), transition rules, `GET /v1/maintenances` list for the authenticated user, and model docs (`docs/maintenance-kanban-model.md`) ([ATP-39])
- Documented REST `/v1` contracts and data strategy baseline (`docs/api-contracts-and-data-strategy.md`) ([ATP-2])
- Documented API ↔ Mobile integration boundary (`docs/api-mobile-boundary.md`) with responsibility matrix, flows and gaps ([ATP-13])
- Documented plan for TypeScript types/client generation from OpenAPI (`docs/openapi-client-plan.md`), including `/api/docs-json` and tool recommendation ([ATP-12])
- Added local Notion CLI tooling to list tasks, show details/acceptance criteria, and suggest or create git branches (`scripts/notion/`) ([ATP-35])
- Added Architecture Decision Records under `docs/adr/` (template, process, backlog and three priority ADRs) ([ATP-4])
- Linked Firebase identity to local User via `firebaseUid`, `POST /v1/auth/bootstrap` and `GET /v1/users/me` ([ATP-30])
- Documented Firebase Google + Email/Password providers and identity policies ([ATP-30]/[ATP-31])
- Configured isolated unit/E2E test suite with helpers, fixtures and coverage scripts ([ATP-17])
- Extended User profile with CNH/document/phone and PUT/PATCH/DELETE operations ([ATP-29])
- Documented auth/user lifecycle decisions in `docs/auth-and-user-lifecycle.md` ([ATP-29])
- Standardized global DTO validation, error codes and `requestId` correlation ([ATP-14])
- Added Maintenance module with vehicle ownership, filters and CRUD ([ATP-28])
- Added Vehicles module with ownership rules and CRUD under `/v1/vehicles` ([ATP-26])
- Added Firebase Auth module with Bearer validation and `GET /v1/auth/me` ([ATP-21])

### Changed
- `UserContextGuard` prefers Bearer Firebase token (lookup by `firebaseUid`) and keeps `X-User-Id` as local-only fallback ([ATP-30])
- Unified API error responses to `{ statusCode, code, message, errors?, requestId }` ([ATP-14])
- Aligned Maintenance Prisma fields to the English API contract (`type`, `serviceDate`, `costCents`, …) ([ATP-28])
- Aligned Vehicle Prisma fields to the English API contract (`brand`, `model`, `year`, `licensePlate`, …) ([ATP-26])
- Added Users module with `POST /v1/users` and `GET /v1/users/:id` ([ATP-25])
- Configured Render deployment blueprint and production bootstrap (`0.0.0.0` + `PORT`) ([ATP-24])
- Added Terminus health check with PostgreSQL connectivity on `GET /v1/health` ([ATP-22])
- Migrated Prisma datasource from SQLite to PostgreSQL ([ATP-22])
- Configured OpenAPI/Swagger documentation with `/v1` prefix and `/api/docs` UI ([ATP-15])

### Changed
- Renamed User field `nome` to `name` to match the public API contract ([ATP-25])

## [0.2.0] - 2026-10-01

### Added
- Added Docker Compose with NestJS (dev) and PostgreSQL environment ([ATP-23])
- Configured Prisma with SQLite and initial User, Vehicle and Maintenance models ([ATP-18])
- Configured GitHub Actions CI pipeline for lint, typecheck, tests and build ([ATP-11])

## [0.1.0] - 2026-09-30

### Added
- Created the initial NestJS API repository ([ATP-19])
- Initialized NestJS with strict TypeScript configuration ([ATP-20])
