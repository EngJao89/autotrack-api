import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { buildEstimatePayload } from './fixtures/estimates';
import { buildMaintenancePayload } from './fixtures/maintenances';
import { validUserProfile } from './fixtures/users';
import { buildVehiclePayload } from './fixtures/vehicles';
import { createTestApp } from './helpers/create-test-app';
import { resetDatabase } from './helpers/database';

const INVITE_CODE_PATTERN = /^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/;

describe('Mechanic links (e2e, ATP-57)', () => {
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
      .send({ isMechanic: true })
      .expect(200);
    return id;
  }

  async function createVehicle(ownerId: string): Promise<string> {
    const response = await http()
      .post('/v1/vehicles')
      .set('X-User-Id', ownerId)
      .send(buildVehiclePayload())
      .expect(201);
    return response.body.id as string;
  }

  async function createInvite(ownerId: string): Promise<string> {
    const response = await http()
      .post('/v1/mechanic-invites')
      .set('X-User-Id', ownerId)
      .expect(201);
    expect(response.body.code).toMatch(INVITE_CODE_PATTERN);
    return response.body.code as string;
  }

  function redeem(mechanicId: string, inviteCode: string) {
    return http()
      .post('/v1/mechanic-links')
      .set('X-User-Id', mechanicId)
      .send({ inviteCode });
  }

  /** owner + mechanic + one vehicle, with an ACTIVE link granting that vehicle. */
  async function activeLink() {
    const ownerId = await createUser('Proprietário');
    const mechanicId = await createMechanic();
    const vehicleId = await createVehicle(ownerId);
    const code = await createInvite(ownerId);
    const pending = await redeem(mechanicId, code).expect(201);
    const linkId = pending.body.id as string;
    await http()
      .post(`/v1/mechanic-links/${linkId}/accept`)
      .set('X-User-Id', ownerId)
      .send({ vehicleIds: [vehicleId] })
      .expect(200);
    return { ownerId, mechanicId, vehicleId, linkId };
  }

  describe('invites and requests', () => {
    it('owner invites, mechanic requests (PENDING), owner accepts with vehicles (ACTIVE)', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicId = await createMechanic();
      const vehicleId = await createVehicle(ownerId);

      const code = await createInvite(ownerId);

      // Codes are case/separator-insensitive for the mechanic.
      const requested = await redeem(
        mechanicId,
        code.toLowerCase().replace('-', ' '),
      ).expect(201);
      expect(requested.body).toMatchObject({
        status: 'PENDING',
        myRole: 'MECHANIC',
        requestedById: mechanicId,
        vehicles: [],
      });
      const linkId = requested.body.id as string;

      // No data access before approval.
      await http()
        .get(`/v1/vehicles/${vehicleId}`)
        .set('X-User-Id', mechanicId)
        .expect(404);

      const accepted = await http()
        .post(`/v1/mechanic-links/${linkId}/accept`)
        .set('X-User-Id', ownerId)
        .send({ vehicleIds: [vehicleId] })
        .expect(200);
      expect(accepted.body).toMatchObject({
        status: 'ACTIVE',
        myRole: 'OWNER',
        vehicles: [expect.objectContaining({ id: vehicleId })],
      });
      expect(accepted.body.owner).not.toHaveProperty('email');

      const shared = await http()
        .get('/v1/vehicles/shared')
        .set('X-User-Id', mechanicId)
        .expect(200);
      expect(shared.body.map((v: { id: string }) => v.id)).toEqual([vehicleId]);

      await http()
        .get(`/v1/vehicles/${vehicleId}`)
        .set('X-User-Id', mechanicId)
        .expect(200);

      // Mechanic does not see the owner's garage as their own.
      const ownGarage = await http()
        .get('/v1/vehicles')
        .set('X-User-Id', mechanicId)
        .expect(200);
      expect(ownGarage.body).toEqual([]);
    });

    it('rejects redeeming an invite twice', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicA = await createMechanic('Mecânico A');
      const mechanicB = await createMechanic('Mecânico B');
      const code = await createInvite(ownerId);

      await redeem(mechanicA, code).expect(201);
      const reuse = await redeem(mechanicB, code).expect(400);

      expect(reuse.body.code).toBe('INVALID_INVITE_CODE');
    });

    it('rejects expired invites', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicId = await createMechanic();
      const code = await createInvite(ownerId);
      await prisma.mechanicInvite.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });

      const response = await redeem(mechanicId, code).expect(400);
      expect(response.body.code).toBe('INVALID_INVITE_CODE');
    });

    it('requires MECHANIC role to request a link', async () => {
      const ownerId = await createUser('Proprietário');
      const plainUserId = await createUser('Comum');
      const code = await createInvite(ownerId);

      const response = await redeem(plainUserId, code).expect(403);
      expect(response.body.code).toBe('ROLE_REQUIRED');

      // The guard runs before the invite is consumed: a real mechanic can still use it.
      const mechanicId = await createMechanic();
      await redeem(mechanicId, code).expect(201);
    });

    it('forbids requesting a link with your own invite', async () => {
      const ownerId = await createMechanic('Proprietário-mecânico');
      const code = await createInvite(ownerId);

      const response = await redeem(ownerId, code).expect(400);
      expect(response.body.code).toBe('SELF_LINK_NOT_ALLOWED');
    });

    it('allows only one open link per owner/mechanic pair', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicId = await createMechanic();
      const first = await createInvite(ownerId);
      const second = await createInvite(ownerId);

      await redeem(mechanicId, first).expect(201);
      const duplicate = await redeem(mechanicId, second).expect(409);
      expect(duplicate.body.code).toBe('MECHANIC_LINK_EXISTS');

      // Database-level guard, independent of the service check.
      await expect(
        prisma.mechanicLink.create({
          data: {
            ownerId,
            mechanicId,
            requestedById: mechanicId,
            status: 'PENDING',
          },
        }),
      ).rejects.toThrow(/MechanicLink_open_pair_key|Unique constraint/);
    });

    it('lets the owner reject a pending request and allows a new request afterwards', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicId = await createMechanic();
      const linkId = (
        await redeem(mechanicId, await createInvite(ownerId)).expect(201)
      ).body.id as string;

      const rejected = await http()
        .post(`/v1/mechanic-links/${linkId}/reject`)
        .set('X-User-Id', ownerId)
        .expect(200);
      expect(rejected.body).toMatchObject({
        status: 'REVOKED',
        endedById: ownerId,
      });

      await http()
        .post(`/v1/mechanic-links/${linkId}/reject`)
        .set('X-User-Id', ownerId)
        .expect(409);

      await redeem(mechanicId, await createInvite(ownerId)).expect(201);
    });

    it('lets the mechanic cancel a pending request', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicId = await createMechanic();
      const linkId = (
        await redeem(mechanicId, await createInvite(ownerId)).expect(201)
      ).body.id as string;

      const cancelled = await http()
        .post(`/v1/mechanic-links/${linkId}/revoke`)
        .set('X-User-Id', mechanicId)
        .expect(200);
      expect(cancelled.body).toMatchObject({
        status: 'REVOKED',
        endedById: mechanicId,
      });
    });

    it('does not let the mechanic approve their own request', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicId = await createMechanic();
      const vehicleId = await createVehicle(ownerId);
      const linkId = (
        await redeem(mechanicId, await createInvite(ownerId)).expect(201)
      ).body.id as string;

      await http()
        .post(`/v1/mechanic-links/${linkId}/accept`)
        .set('X-User-Id', mechanicId)
        .send({ vehicleIds: [vehicleId] })
        .expect(404);
    });

    it('rejects granting vehicles the owner does not own', async () => {
      const ownerId = await createUser('Proprietário');
      const otherOwnerId = await createUser('Outro');
      const mechanicId = await createMechanic();
      const foreignVehicleId = await createVehicle(otherOwnerId);
      const linkId = (
        await redeem(mechanicId, await createInvite(ownerId)).expect(201)
      ).body.id as string;

      const response = await http()
        .post(`/v1/mechanic-links/${linkId}/accept`)
        .set('X-User-Id', ownerId)
        .send({ vehicleIds: [foreignVehicleId] })
        .expect(400);
      expect(response.body.code).toBe('VEHICLE_NOT_OWNED');
    });
  });

  describe('repair and maintenance access for the mechanic', () => {
    it('reads and writes maintenances/estimates, with audit fields, but cannot delete or change estimate status', async () => {
      const { ownerId, mechanicId, vehicleId } = await activeLink();

      const maintenance = await http()
        .post(`/v1/vehicles/${vehicleId}/maintenances`)
        .set('X-User-Id', mechanicId)
        .send(buildMaintenancePayload())
        .expect(201);
      expect(maintenance.body).toMatchObject({
        createdById: mechanicId,
        updatedById: mechanicId,
      });
      const maintenanceId = maintenance.body.id as string;

      const ownerView = await http()
        .get(`/v1/vehicles/${vehicleId}/maintenances`)
        .set('X-User-Id', ownerId)
        .expect(200);
      expect(ownerView.body.map((m: { id: string }) => m.id)).toContain(
        maintenanceId,
      );

      await http()
        .patch(`/v1/maintenances/${maintenanceId}`)
        .set('X-User-Id', mechanicId)
        .send({ notes: 'Trocado pelo mecânico' })
        .expect(200);

      await http()
        .delete(`/v1/maintenances/${maintenanceId}`)
        .set('X-User-Id', mechanicId)
        .expect(403);

      const estimate = await http()
        .post(`/v1/vehicles/${vehicleId}/estimates`)
        .set('X-User-Id', mechanicId)
        .send(buildEstimatePayload())
        .expect(201);
      expect(estimate.body).toMatchObject({
        status: 'DRAFT',
        createdById: mechanicId,
        updatedById: mechanicId,
      });
      const estimateId = estimate.body.id as string;

      // Mechanic edits DRAFT content…
      await http()
        .patch(`/v1/estimates/${estimateId}`)
        .set('X-User-Id', mechanicId)
        .send({ description: 'Revisado na oficina' })
        .expect(200);

      // …but only the owner finalizes the estimate.
      const finalizeAttempt = await http()
        .patch(`/v1/estimates/${estimateId}`)
        .set('X-User-Id', mechanicId)
        .send({ status: 'FINALIZED' })
        .expect(403);
      expect(finalizeAttempt.body.code).toBe('OWNER_ONLY');

      const finalized = await http()
        .patch(`/v1/estimates/${estimateId}`)
        .set('X-User-Id', ownerId)
        .send({ status: 'FINALIZED' })
        .expect(200);
      expect(finalized.body).toMatchObject({
        status: 'FINALIZED',
        updatedById: ownerId,
      });

      await http()
        .delete(`/v1/estimates/${estimateId}`)
        .set('X-User-Id', mechanicId)
        .expect(403);
    });

    it('keeps vehicle edits and deletion owner-only (mechanic gets 404)', async () => {
      const { mechanicId, vehicleId } = await activeLink();

      await http()
        .patch(`/v1/vehicles/${vehicleId}`)
        .set('X-User-Id', mechanicId)
        .send({ color: 'Azul' })
        .expect(404);

      await http()
        .delete(`/v1/vehicles/${vehicleId}`)
        .set('X-User-Id', mechanicId)
        .expect(404);
    });
  });

  describe('revocation and history', () => {
    it('cuts access immediately on revoke while keeping the link and grant rows', async () => {
      const { ownerId, mechanicId, vehicleId, linkId } = await activeLink();
      const maintenance = await http()
        .post(`/v1/vehicles/${vehicleId}/maintenances`)
        .set('X-User-Id', mechanicId)
        .send(buildMaintenancePayload())
        .expect(201);

      const revoked = await http()
        .post(`/v1/mechanic-links/${linkId}/revoke`)
        .set('X-User-Id', ownerId)
        .expect(200);
      expect(revoked.body).toMatchObject({
        status: 'REVOKED',
        endedById: ownerId,
      });

      await http()
        .get(`/v1/vehicles/${vehicleId}`)
        .set('X-User-Id', mechanicId)
        .expect(404);
      await http()
        .get(`/v1/maintenances/${maintenance.body.id}`)
        .set('X-User-Id', mechanicId)
        .expect(404);
      await http()
        .post(`/v1/vehicles/${vehicleId}/maintenances`)
        .set('X-User-Id', mechanicId)
        .send(buildMaintenancePayload())
        .expect(404);

      // History: the link is still readable by both sides and can't be revoked twice.
      const history = await http()
        .get(`/v1/mechanic-links/${linkId}`)
        .set('X-User-Id', mechanicId)
        .expect(200);
      expect(history.body.status).toBe('REVOKED');

      await http()
        .post(`/v1/mechanic-links/${linkId}/revoke`)
        .set('X-User-Id', ownerId)
        .expect(409);

      const grants = await prisma.mechanicVehicleGrant.findMany({
        where: { linkId },
      });
      expect(grants).toHaveLength(1);
      expect(grants[0].revokedAt).toBeNull();
      expect(
        await prisma.maintenance.count({ where: { id: maintenance.body.id } }),
      ).toBe(1);
    });

    it('lets the owner withdraw and re-grant single vehicles', async () => {
      const {
        ownerId,
        mechanicId,
        vehicleId: firstVehicle,
        linkId,
      } = await activeLink();
      const secondVehicle = await createVehicle(ownerId);

      const added = await http()
        .post(`/v1/mechanic-links/${linkId}/vehicles`)
        .set('X-User-Id', ownerId)
        .send({ vehicleIds: [secondVehicle] })
        .expect(200);
      expect(added.body.vehicles).toHaveLength(2);

      await http()
        .delete(`/v1/mechanic-links/${linkId}/vehicles/${firstVehicle}`)
        .set('X-User-Id', ownerId)
        .expect(204);

      await http()
        .get(`/v1/vehicles/${firstVehicle}`)
        .set('X-User-Id', mechanicId)
        .expect(404);
      await http()
        .get(`/v1/vehicles/${secondVehicle}`)
        .set('X-User-Id', mechanicId)
        .expect(200);

      await http()
        .delete(`/v1/mechanic-links/${linkId}/vehicles/${firstVehicle}`)
        .set('X-User-Id', ownerId)
        .expect(404);

      const regranted = await http()
        .post(`/v1/mechanic-links/${linkId}/vehicles`)
        .set('X-User-Id', ownerId)
        .send({ vehicleIds: [firstVehicle] })
        .expect(200);
      expect(regranted.body.vehicles).toHaveLength(2);
    });

    it('only lets the owner manage grants (mechanic gets 404)', async () => {
      const { mechanicId, vehicleId, linkId } = await activeLink();

      await http()
        .post(`/v1/mechanic-links/${linkId}/vehicles`)
        .set('X-User-Id', mechanicId)
        .send({ vehicleIds: [vehicleId] })
        .expect(404);
      await http()
        .delete(`/v1/mechanic-links/${linkId}/vehicles/${vehicleId}`)
        .set('X-User-Id', mechanicId)
        .expect(404);
    });

    it('does not allow granting vehicles on a non-active link', async () => {
      const ownerId = await createUser('Proprietário');
      const mechanicId = await createMechanic();
      const vehicleId = await createVehicle(ownerId);
      const linkId = (
        await redeem(mechanicId, await createInvite(ownerId)).expect(201)
      ).body.id as string;

      const response = await http()
        .post(`/v1/mechanic-links/${linkId}/vehicles`)
        .set('X-User-Id', ownerId)
        .send({ vehicleIds: [vehicleId] })
        .expect(409);
      expect(response.body.code).toBe('INVALID_LINK_STATE');
    });
  });

  describe('listing and profile flag', () => {
    it('lists links for both sides and filters by status', async () => {
      const { ownerId, mechanicId, linkId } = await activeLink();

      const ownerList = await http()
        .get('/v1/mechanic-links')
        .set('X-User-Id', ownerId)
        .expect(200);
      const mechanicList = await http()
        .get('/v1/mechanic-links?status=ACTIVE')
        .set('X-User-Id', mechanicId)
        .expect(200);

      expect(ownerList.body.map((l: { id: string }) => l.id)).toEqual([linkId]);
      expect(ownerList.body[0].myRole).toBe('OWNER');
      expect(mechanicList.body[0].myRole).toBe('MECHANIC');

      const pendingOnly = await http()
        .get('/v1/mechanic-links?status=PENDING')
        .set('X-User-Id', ownerId)
        .expect(200);
      expect(pendingOnly.body).toEqual([]);
    });

    it('returns 404 for outsiders instead of revealing the link', async () => {
      const { linkId } = await activeLink();
      const outsiderId = await createUser('Terceiro');

      await http()
        .get(`/v1/mechanic-links/${linkId}`)
        .set('X-User-Id', outsiderId)
        .expect(404);
    });

    it('keeps role/isMechanic when PUT omits them, and PATCH toggles role', async () => {
      const mechanicId = await createMechanic();

      await http()
        .put(`/v1/users/${mechanicId}`)
        .set('X-User-Id', mechanicId)
        .send(validUserProfile)
        .expect(200);

      const profile = await http()
        .get(`/v1/users/${mechanicId}`)
        .set('X-User-Id', mechanicId)
        .expect(200);
      expect(profile.body.role).toBe('MECHANIC');
      expect(profile.body.isMechanic).toBe(true);

      const patched = await http()
        .patch(`/v1/users/${mechanicId}`)
        .set('X-User-Id', mechanicId)
        .send({ role: 'USER' })
        .expect(200);
      expect(patched.body.role).toBe('USER');
      expect(patched.body.isMechanic).toBe(false);
    });

  });
});
