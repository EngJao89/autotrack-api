import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AUTH_ERROR_CODE } from '../src/auth/auth.constants';
import { AuthUnauthorizedException } from '../src/auth/exceptions/auth-unauthorized.exception';
import { PrismaService } from '../src/prisma/prisma.service';
import { USER_PHOTO_MAX_BYTES } from '../src/users/photo/user-photo.constants';
import {
  createAuthenticatedUser,
  createFirebaseTokenVerifierMock,
} from './helpers/auth';
import { createTestApp } from './helpers/create-test-app';
import { resetDatabase } from './helpers/database';
import { FakePhotoStorage } from './helpers/fake-photo-storage';
import { buildCreateUserPayload } from './fixtures/users';

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
const JPEG_BYTES = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(64, 2),
]);

describe('User profile photo (e2e, ATP-52)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let photoStorage: FakePhotoStorage;

  beforeAll(async () => {
    photoStorage = new FakePhotoStorage();
    const verifier = createFirebaseTokenVerifierMock({
      verifyIdToken: jest.fn(async (token: string) => {
        if (token !== 'token-owner') {
          throw new AuthUnauthorizedException(
            AUTH_ERROR_CODE.TOKEN_INVALID,
            'Authentication token is invalid or expired',
          );
        }
        return createAuthenticatedUser({
          userId: 'firebase-owner',
          firebaseUid: 'firebase-owner',
        });
      }),
    });
    const setup = await createTestApp({
      firebaseVerifier: verifier,
      photoStorage,
    });
    app = setup.app;
    prisma = setup.prisma;
  });

  afterEach(async () => {
    photoStorage.objects.clear();
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createUser(
    overrides: { name?: string } = {},
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/v1/users')
      .send(buildCreateUserPayload(overrides))
      .expect(201);
    return response.body.id as string;
  }

  function uploadPhoto(
    userId: string,
    buffer: Buffer,
    filename = 'avatar.png',
  ) {
    return request(app.getHttpServer())
      .put(`/v1/users/${userId}/photo`)
      .set('X-User-Id', userId)
      .attach('file', buffer, { filename, contentType: 'image/png' });
  }

  it('PUT /v1/users/:id/photo requires auth', async () => {
    const userId = await createUser();

    await request(app.getHttpServer())
      .put(`/v1/users/${userId}/photo`)
      .attach('file', PNG_BYTES, 'avatar.png')
      .expect(401);

    expect(photoStorage.objects.size).toBe(0);
  });

  it('PUT /v1/users/:id/photo forbids changing another user photo', async () => {
    const owner = await createUser({ name: 'Owner' });
    const other = await createUser({ name: 'Other' });

    await request(app.getHttpServer())
      .put(`/v1/users/${owner}/photo`)
      .set('X-User-Id', other)
      .attach('file', PNG_BYTES, 'avatar.png')
      .expect(403);

    expect(photoStorage.objects.size).toBe(0);
  });

  it('PUT /v1/users/:id/photo rejects a request without the file field', async () => {
    const userId = await createUser();

    await request(app.getHttpServer())
      .put(`/v1/users/${userId}/photo`)
      .set('X-User-Id', userId)
      .field('other', 'value')
      .expect(400);
  });

  it('PUT /v1/users/:id/photo rejects unsupported image content', async () => {
    const userId = await createUser();

    await uploadPhoto(userId, Buffer.from('GIF89a-not-allowed')).expect(415);

    expect(photoStorage.objects.size).toBe(0);
  });

  it('PUT /v1/users/:id/photo rejects files above 5 MB', async () => {
    const userId = await createUser();
    const oversized = Buffer.concat([
      PNG_BYTES,
      Buffer.alloc(USER_PHOTO_MAX_BYTES),
    ]);

    await uploadPhoto(userId, oversized).expect(413);

    expect(photoStorage.objects.size).toBe(0);
  });

  it('PUT /v1/users/:id/photo stores the photo and returns a signed photoUrl', async () => {
    const userId = await createUser();

    const response = await uploadPhoto(userId, JPEG_BYTES, 'avatar.png').expect(
      200,
    );

    expect(response.body).toMatchObject({ id: userId });
    expect(response.body.photoUrl).toEqual(expect.stringContaining('ttl=3600'));
    expect(response.body).not.toHaveProperty('photoPath');
    expect(response.body).not.toHaveProperty('firebaseUid');

    expect(photoStorage.objects.size).toBe(1);
    const [[path, stored]] = [...photoStorage.objects.entries()];
    expect(path).toMatch(
      new RegExp(`^users/${userId}/profile-photo/.+\\.jpg$`),
    );
    expect(stored.contentType).toBe('image/jpeg');

    const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(row.photoPath).toBe(path);
  });

  it('GET /v1/users/:id exposes the photoUrl only to the owner', async () => {
    const userId = await createUser();
    await uploadPhoto(userId, PNG_BYTES).expect(200);

    const own = await request(app.getHttpServer())
      .get(`/v1/users/${userId}`)
      .set('X-User-Id', userId)
      .expect(200);

    expect(own.body.photoUrl).toEqual(expect.any(String));
  });

  it('PUT replaces the photo and removes the previous object', async () => {
    const userId = await createUser();
    await uploadPhoto(userId, PNG_BYTES).expect(200);
    const [[firstPath]] = [...photoStorage.objects.entries()];

    await uploadPhoto(userId, JPEG_BYTES, 'second.jpg').expect(200);

    expect(photoStorage.objects.size).toBe(1);
    expect(photoStorage.objects.has(firstPath)).toBe(false);
  });

  it('DELETE /v1/users/:id/photo removes the object and clears photoUrl', async () => {
    const userId = await createUser();
    await uploadPhoto(userId, PNG_BYTES).expect(200);

    await request(app.getHttpServer())
      .delete(`/v1/users/${userId}/photo`)
      .set('X-User-Id', userId)
      .expect(204);

    expect(photoStorage.objects.size).toBe(0);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(row.photoPath).toBeNull();

    const profile = await request(app.getHttpServer())
      .get(`/v1/users/${userId}`)
      .set('X-User-Id', userId)
      .expect(200);
    expect(profile.body.photoUrl).toBeNull();
  });

  it('DELETE /v1/users/:id/photo is idempotent and forbids other users', async () => {
    const owner = await createUser({ name: 'Owner' });
    const other = await createUser({ name: 'Other' });

    await request(app.getHttpServer())
      .delete(`/v1/users/${owner}/photo`)
      .set('X-User-Id', other)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/v1/users/${owner}/photo`)
      .set('X-User-Id', owner)
      .expect(204);
  });

  it('DELETE /v1/users/:id also removes the stored photo', async () => {
    const userId = await createUser();
    await uploadPhoto(userId, PNG_BYTES).expect(200);

    await request(app.getHttpServer())
      .delete(`/v1/users/${userId}`)
      .set('X-User-Id', userId)
      .expect(204);

    expect(photoStorage.objects.size).toBe(0);
  });

  it('GET /v1/users/me returns the photoUrl for the Bearer identity', async () => {
    const userId = await createUser();
    await prisma.user.update({
      where: { id: userId },
      data: { firebaseUid: 'firebase-owner' },
    });
    await uploadPhoto(userId, PNG_BYTES).expect(200);

    const me = await request(app.getHttpServer())
      .get('/v1/users/me')
      .set('Authorization', 'Bearer token-owner')
      .expect(200);

    expect(me.body).toMatchObject({ id: userId });
    expect(me.body.photoUrl).toEqual(expect.any(String));
    expect(me.body).not.toHaveProperty('firebaseUid');
  });
});
