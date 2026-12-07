import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { buildVehiclePayload } from './fixtures/vehicles';
import { createTestApp } from './helpers/create-test-app';
import { resetDatabase } from './helpers/database';

describe('Mechanic profiles (e2e, ATP-56)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    prisma = setup.prisma;
  });

  afterEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function createUser(name: string): Promise<string> {
    const response = await http()
      .post('/v1/users')
      .send({ email: `user-${randomUUID()}@example.com`, name })
      .expect(201);
    return response.body.id as string;
  }

  async function createMechanic(name = 'Oficina'): Promise<string> {
    const id = await createUser(name);
    await http()
      .patch(`/v1/users/${id}`)
      .set('X-User-Id', id)
      .send({ role: 'MECHANIC' })
      .expect(200);
    return id;
  }

  const profilePayload = {
    displayName: 'Oficina Centro',
    document: '11222333000181',
    documentType: 'CNPJ',
    phone: '+5511999999999',
    city: 'São Paulo',
    serviceAddress: 'Rua das Oficinas, 100',
    specialties: ['motor', 'freios'],
    description: 'Diagnóstico eletrônico',
  };

  function createProfile(mechanicId: string) {
    return http()
      .post('/v1/mechanic-profiles')
      .set('X-User-Id', mechanicId)
      .send(profilePayload);
  }

  async function activeLink() {
    const ownerId = await createUser('Proprietário');
    const mechanicId = await createMechanic();
    const vehicle = await http()
      .post('/v1/vehicles')
      .set('X-User-Id', ownerId)
      .send(buildVehiclePayload())
      .expect(201);
    const invite = await http()
      .post('/v1/mechanic-invites')
      .set('X-User-Id', ownerId)
      .expect(201);
    const pending = await http()
      .post('/v1/mechanic-links')
      .set('X-User-Id', mechanicId)
      .send({ inviteCode: invite.body.code })
      .expect(201);
    await http()
      .post(`/v1/mechanic-links/${pending.body.id}/accept`)
      .set('X-User-Id', ownerId)
      .send({ vehicleIds: [vehicle.body.id] })
      .expect(200);
    return { ownerId, mechanicId };
  }

  describe('authorization', () => {
    it('rejects USER with 403 ROLE_REQUIRED on create/get/patch', async () => {
      const userId = await createUser('Usuário');

      const create = await http()
        .post('/v1/mechanic-profiles')
        .set('X-User-Id', userId)
        .send({ displayName: 'Oficina' })
        .expect(403);
      expect(create.body.code).toBe('ROLE_REQUIRED');

      const me = await http()
        .get('/v1/mechanic-profiles/me')
        .set('X-User-Id', userId)
        .expect(403);
      expect(me.body.code).toBe('ROLE_REQUIRED');

      const patch = await http()
        .patch('/v1/mechanic-profiles/me')
        .set('X-User-Id', userId)
        .send({ city: 'São Paulo' })
        .expect(403);
      expect(patch.body.code).toBe('ROLE_REQUIRED');
    });
  });

  describe('self-service', () => {
    it('mechanic creates, gets and patches professional profile', async () => {
      const mechanicId = await createMechanic();

      const created = await createProfile(mechanicId).expect(201);
      expect(created.body).toMatchObject({
        userId: mechanicId,
        displayName: 'Oficina Centro',
        document: '11222333000181',
        documentType: 'CNPJ',
        specialties: ['motor', 'freios'],
      });

      const me = await http()
        .get('/v1/mechanic-profiles/me')
        .set('X-User-Id', mechanicId)
        .expect(200);
      expect(me.body.id).toBe(created.body.id);
      expect(me.body.document).toBe('11222333000181');

      const patched = await http()
        .patch('/v1/mechanic-profiles/me')
        .set('X-User-Id', mechanicId)
        .send({ city: 'Campinas', specialties: null })
        .expect(200);
      expect(patched.body.city).toBe('Campinas');
      expect(patched.body.specialties).toEqual([]);
    });

    it('second create returns 409 PROFILE_ALREADY_EXISTS', async () => {
      const mechanicId = await createMechanic();
      await createProfile(mechanicId).expect(201);

      const again = await createProfile(mechanicId).expect(409);
      expect(again.body.code).toBe('PROFILE_ALREADY_EXISTS');
    });

    it('get/patch before create returns 404', async () => {
      const mechanicId = await createMechanic();

      const me = await http()
        .get('/v1/mechanic-profiles/me')
        .set('X-User-Id', mechanicId)
        .expect(404);
      expect(me.body.code).toBe('PROFILE_NOT_FOUND');

      await http()
        .patch('/v1/mechanic-profiles/me')
        .set('X-User-Id', mechanicId)
        .send({ city: 'São Paulo' })
        .expect(404);
    });

    it('rejects invalid document with 400', async () => {
      const mechanicId = await createMechanic();
      await http()
        .post('/v1/mechanic-profiles')
        .set('X-User-Id', mechanicId)
        .send({ displayName: 'Oficina', document: '123' })
        .expect(400);
    });
  });

  describe('visibility (LGPD)', () => {
    it('owner with ACTIVE link sees public profile without document', async () => {
      const { ownerId, mechanicId } = await activeLink();
      await createProfile(mechanicId).expect(201);

      const response = await http()
        .get(`/v1/mechanic-profiles/${mechanicId}`)
        .set('X-User-Id', ownerId)
        .expect(200);

      expect(response.body.displayName).toBe('Oficina Centro');
      expect(response.body.city).toBe('São Paulo');
      expect(response.body.specialties).toEqual(['motor', 'freios']);
      expect(response.body).not.toHaveProperty('document');
      expect(response.body).not.toHaveProperty('documentType');
    });

    it('self via :userId still receives full profile', async () => {
      const mechanicId = await createMechanic();
      await createProfile(mechanicId).expect(201);

      const response = await http()
        .get(`/v1/mechanic-profiles/${mechanicId}`)
        .set('X-User-Id', mechanicId)
        .expect(200);

      expect(response.body.document).toBe('11222333000181');
      expect(response.body.documentType).toBe('CNPJ');
    });

    it('stranger without ACTIVE link gets 404', async () => {
      const mechanicId = await createMechanic();
      const strangerId = await createUser('Estranho');
      await createProfile(mechanicId).expect(201);

      await http()
        .get(`/v1/mechanic-profiles/${mechanicId}`)
        .set('X-User-Id', strangerId)
        .expect(404);
    });
  });
});
