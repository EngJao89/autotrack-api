import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { MAX_ACTIVE_DEVICES_PER_USER } from '../src/devices/device.constants';
import { DevicesService } from '../src/devices/devices.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import { resetDatabase } from './helpers/database';

const token = (suffix: string) =>
  `ExponentPushToken[${suffix.padEnd(20, 'x')}]`;

describe('Push devices (e2e, ATP-63)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let devices: DevicesService;

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    prisma = setup.prisma;
    devices = app.get(DevicesService);
  });

  afterEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function createUser(name = 'User'): Promise<string> {
    const response = await http()
      .post('/v1/users')
      .send({ email: `user-${randomUUID()}@example.com`, name })
      .expect(201);
    return response.body.id as string;
  }

  it('registers a device for the authenticated user (idempotent)', async () => {
    const userId = await createUser();
    const pushToken = token('idempotent-token-01');

    const first = await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({
        pushToken,
        platform: 'ANDROID',
        deviceId: 'install-1',
      })
      .expect(200);

    expect(first.body).toMatchObject({
      pushToken,
      platform: 'ANDROID',
      deviceId: 'install-1',
      active: true,
    });
    expect(first.body).not.toHaveProperty('userId');
    expect(first.body).not.toHaveProperty('deactivationReason');

    const second = await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({
        pushToken,
        platform: 'IOS',
        deviceId: 'install-1',
      })
      .expect(200);

    expect(second.body.id).toBe(first.body.id);
    expect(second.body.platform).toBe('IOS');

    const list = await http()
      .get('/v1/devices')
      .set('X-User-Id', userId)
      .expect(200);

    expect(list.body.items).toHaveLength(1);
  });

  it('rejects invalid token format and ignores client userId in body', async () => {
    const userId = await createUser();

    const invalid = await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({
        pushToken: 'fcm-raw-token-that-is-long-enough',
        platform: 'ANDROID',
      })
      .expect(400);

    expect(invalid.body.code).toBe('INVALID_PUSH_TOKEN');

    await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({
        pushToken: token('with-extra-userid'),
        platform: 'WEB',
        userId: 'attacker-should-be-ignored',
      })
      .expect(400); // forbidNonWhitelisted
  });

  it('reassigns a token from another account and deactivates the previous link', async () => {
    const ownerA = await createUser('OwnerA');
    const ownerB = await createUser('OwnerB');
    const pushToken = token('shared-across-accounts');

    await http()
      .put('/v1/devices')
      .set('X-User-Id', ownerA)
      .send({ pushToken, platform: 'ANDROID', deviceId: 'phone-a' })
      .expect(200);

    const reassigned = await http()
      .put('/v1/devices')
      .set('X-User-Id', ownerB)
      .send({ pushToken, platform: 'ANDROID', deviceId: 'phone-b' })
      .expect(200);

    expect(reassigned.body.active).toBe(true);

    const listA = await http()
      .get('/v1/devices')
      .set('X-User-Id', ownerA)
      .expect(200);
    const listB = await http()
      .get('/v1/devices')
      .set('X-User-Id', ownerB)
      .expect(200);

    expect(listA.body.items).toHaveLength(0);
    expect(listB.body.items).toHaveLength(1);
    expect(listB.body.items[0].pushToken).toBe(pushToken);

    const previous = await prisma.pushDevice.findFirst({
      where: { userId: ownerA, pushToken },
    });
    expect(previous?.active).toBe(false);
    expect(previous?.deactivationReason).toBe('REASSIGNED');
  });

  it('unregisters on logout and removes by id', async () => {
    const userId = await createUser();
    const pushToken = token('logout-flow-token');

    const registered = await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({ pushToken, platform: 'IOS', deviceId: 'phone-1' })
      .expect(200);

    const logout = await http()
      .post('/v1/devices/unregister')
      .set('X-User-Id', userId)
      .send({ pushToken })
      .expect(200);

    expect(logout.body.deactivated).toBe(1);

    const list = await http()
      .get('/v1/devices')
      .set('X-User-Id', userId)
      .expect(200);
    expect(list.body.items).toHaveLength(0);

    // Re-register then delete by id
    const again = await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({ pushToken, platform: 'IOS', deviceId: 'phone-1' })
      .expect(200);

    await http()
      .delete(`/v1/devices/${again.body.id}`)
      .set('X-User-Id', userId)
      .expect(204);

    // Other user cannot see/delete
    const other = await createUser('Other');
    await http()
      .delete(`/v1/devices/${registered.body.id}`)
      .set('X-User-Id', other)
      .expect(404);
  });

  it('cascades device removal when the account is deleted', async () => {
    const userId = await createUser();
    await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({
        pushToken: token('account-delete'),
        platform: 'ANDROID',
      })
      .expect(200);

    await http()
      .delete(`/v1/users/${userId}`)
      .set('X-User-Id', userId)
      .expect(204);

    const remaining = await prisma.pushDevice.count({ where: { userId } });
    expect(remaining).toBe(0);
  });

  it('enforces max active devices and supports provider/inactivity helpers', async () => {
    const userId = await createUser();

    for (let i = 0; i < MAX_ACTIVE_DEVICES_PER_USER; i++) {
      await http()
        .put('/v1/devices')
        .set('X-User-Id', userId)
        .send({
          pushToken: token(`limit-${i}`),
          platform: 'ANDROID',
        })
        .expect(200);
    }

    const over = await http()
      .put('/v1/devices')
      .set('X-User-Id', userId)
      .send({
        pushToken: token('limit-overflow'),
        platform: 'ANDROID',
      })
      .expect(400);

    expect(over.body.code).toBe('DEVICE_LIMIT_EXCEEDED');

    const tokens = await devices.listActiveTokens(userId);
    expect(tokens).toHaveLength(MAX_ACTIVE_DEVICES_PER_USER);

    const invalidated = await devices.deactivateInvalidTokens([tokens[0]]);
    expect(invalidated).toBe(1);

    await prisma.pushDevice.updateMany({
      where: { userId, active: true },
      data: { lastUsedAt: new Date('2020-01-01T00:00:00.000Z') },
    });
    const purged = await devices.purgeInactive(30);
    expect(purged).toBeGreaterThan(0);
  });
});
