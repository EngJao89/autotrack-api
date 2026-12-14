# Auth and user lifecycle decisions (ATP-29 / ATP-30)

## Authentication model

**Decision: external provider only (Firebase Authentication).**

- Login, registration, password recovery and tokens stay in the Auth/Firebase layer.
- The User module stores the local profile linked by **`firebaseUid`** (stable external identity).
- User DTOs and endpoints **never** accept `password`, `passwordHash`, `token`, `firebaseUid` (writable) or other secrets.
- The API does **not** issue its own JWT login.

## Identity linkage (ATP-30)

| Field | Unique | Notes |
|---|---|---|
| `firebaseUid` | yes (nullable unique) | Primary link to Firebase; set only by bootstrap/sync |
| `email` | yes | Provider data; synced from Firebase when safe |
| `document` | yes (nullable unique) | CPF/CNPJ identity |
| `cnh` | yes (nullable unique) | Driver license |
| `phone` | no | Same phone may appear in different accounts |

### Bootstrap policy

`POST /v1/auth/bootstrap` (Bearer Firebase ID Token; body opcional):

1. Lookup by `firebaseUid` → if found, sync permitted fields and return (`created: false`). Body `role` is **ignored** on existing accounts.
2. Else lookup by email:
   - Same email with **different** `firebaseUid` → `409` (no improper linking).
   - Same email with **null** `firebaseUid` → link Firebase UID (migration path for local `POST /v1/users` users).
3. Else create minimum profile (`firebaseUid`, `email`, optional `name` from token, `role` from body or default `USER`) (`created: true`).

### Roles (ATP-54 / ATP-55)

- Domain map: ADR 0007 (ATP-54). Details: ADR 0005 (papel), ADR 0004 (vínculo/acesso).
- Canonical field: `User.role` (`USER` | `MECHANIC`), default `USER`.
- `isMechanic` mirrors `role === MECHANIC` and stays in sync on writes.
- Profile responses (`bootstrap` user, `GET /v1/users/me`, `GET /v1/users/:id`) include both `role` and `isMechanic`.
- Change after signup: `PATCH /v1/users/:id` with `role` and/or `isMechanic` (owner only). Prefer `role`.
- Route guard: `@Roles('MECHANIC')` on `POST /v1/mechanic-links`. Resource access remains ownership/grant based (ADR 0004).
- Firebase custom claims are **not** used for role in MVP (see ADR 0005).

### Email policy

- Email is **provider data**. The API syncs it from the verified token on bootstrap when the new email is free.
- Profile PUT/PATCH **never** accept email changes.
- Changing email in production should happen in Firebase (re-auth as needed); next bootstrap syncs it.
- **Unverified emails** may bootstrap in MVP. Prefer requiring `email_verified` for sensitive operations in a later hardening task.

### Authorization

- Authorize by the authenticated `firebaseUid` → resolve local `User.id`.
- Never use email alone as the authorization identifier.
- `GET /v1/users/me` returns the local profile for the token's `firebaseUid` (`404` if not bootstrapped).
- `GET /v1/users/:id` requires auth (Bearer or local `X-User-Id`) and returns only the caller's own profile (`403` for another id).
- Profile reads (`/users/me`, `/users/:id`) return `UserProfileResponseDto`: no `firebaseUid`, no hashes or tokens. `document` and `cnh` are returned in full, only to the owner (ATP-49).
- `PUT` / `PATCH` / `DELETE` `/v1/users/:id` require ownership: path `:id` must equal the resolved local actor (`403` otherwise).
- Resource modules (vehicles, maintenances) use `UserContextGuard`:
  1. Prefer `Authorization: Bearer <firebase-id-token>`
  2. Fall back to `X-User-Id` only outside production (local adapter)

## Profile uniqueness

Values are normalized **before** uniqueness checks and persistence (digits only for documents/CNH; E.164-like for phone).

## CNH policy (MVP)

`cnh` is **optional**. It is not required to create or update a profile.

## PUT semantics

`PUT /v1/users/:id` performs a **full replacement of mutable profile fields**:

- Mutable fields: `name`, `cnh`, `document`, `documentType`, `phone`
- Omitted fields are set to `null`
- `email`, `id`, `firebaseUid`, `createdAt`, `updatedAt` are never accepted in the body

`PATCH /v1/users/:id` updates **only** the fields present in the payload. Explicit `null` clears a field.

## DELETE policy

`DELETE /v1/users/:id` performs a **physical delete**.

- Related `Vehicle` rows (and their `Maintenance` rows) are removed by Prisma/Postgres `ON DELETE CASCADE`
- Push devices (`PushDevice`), notifications and preferences are also removed by `ON DELETE CASCADE` (ATP-63 / ATP-65)
- Soft-delete / anonymization (`deletedAt`) is deferred to a future LGPD hardening task

### Logout and push devices (ATP-63)

- App logout should call `POST /v1/devices/unregister` with the current `pushToken` (and/or `deviceId`) so the device stops receiving push for that account.
- Account deletion removes all device rows via CASCADE; no separate client call is required.

## Profile photo (ATP-52)

- Endpoints: `PUT /v1/users/:id/photo` (multipart field `file`) and `DELETE /v1/users/:id/photo`. Owner only (`403` otherwise); idempotent delete.
- Accepted formats: JPEG, PNG, WEBP, detected from the file's magic bytes (client mimetype/filename are ignored). Max 5 MB. Otherwise `415` / `413`.
- Upload goes through the API (no direct client-to-bucket upload), so validation stays server-side.
- Storage: Firebase Storage behind the `UserPhotoStorage` port (`FIREBASE_STORAGE_BUCKET`). The bucket is private; the DB stores only `User.photoPath`.
- Reads: `photoUrl` on `GET /v1/users/me` and `GET /v1/users/:id` is a signed URL valid for 1 h. If signing fails, the profile is still returned with `photoUrl: null`.
- Replace deletes the previous object after the DB update. Account deletion deletes the object after the user row. Storage failures are logged, not surfaced to the caller.
- Not exposed: `photoPath`, in any response.

## Related docs

- Firebase console providers: [`docs/firebase-providers.md`](firebase-providers.md)
