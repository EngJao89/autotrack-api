import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { NotificationsService } from '../src/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import { resetDatabase } from './helpers/database';

describe('Notifications inbox (e2e, ATP-65)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let notifications: NotificationsService;

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    prisma = setup.prisma;
    notifications = app.get(NotificationsService);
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

  async function seedNotification(
    userId: string,
    overrides: {
      title?: string;
      createdAt?: Date;
      eventType?: 'MECHANIC_LINK_REQUESTED' | 'ESTIMATE_CREATED';
      idempotencyKey?: string;
    } = {},
  ) {
    const created = await notifications.create({
      userId,
      eventType: overrides.eventType ?? 'MECHANIC_LINK_REQUESTED',
      title: overrides.title ?? 'Pedido de vínculo',
      body: 'Um mecânico solicitou acesso.',
      resourceType: 'mechanic_link',
      resourceId: 'clxlink1',
      idempotencyKey: overrides.idempotencyKey,
    });
    if (!created) throw new Error('expected notification');

    if (overrides.createdAt) {
      await prisma.notification.update({
        where: { id: created.id },
        data: { createdAt: overrides.createdAt },
      });
    }
    return created.id;
  }

  it('lists only the caller notifications and hides internal fields', async () => {
    const ownerId = await createUser('Owner');
    const otherId = await createUser('Other');
    await seedNotification(ownerId, { title: 'Minha' });
    await seedNotification(otherId, { title: 'Alheia' });

    const response = await http()
      .get('/v1/notifications')
      .set('X-User-Id', ownerId)
      .expect(200);

    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].title).toBe('Minha');
    expect(response.body.items[0]).toMatchObject({
      type: 'MECHANIC_LINK_REQUESTED',
      body: 'Um mecânico solicitou acesso.',
      resource: { type: 'mechanic_link', id: 'clxlink1' },
      readAt: null,
    });
    expect(response.body.items[0]).not.toHaveProperty('actorId');
    expect(response.body.items[0]).not.toHaveProperty('idempotencyKey');
    expect(response.body.items[0]).not.toHaveProperty('userId');
  });

  it('paginates stably without duplicates or omissions', async () => {
    const userId = await createUser();
    const times = [
      new Date('2026-12-11T10:00:03.000Z'),
      new Date('2026-12-11T10:00:02.000Z'),
      new Date('2026-12-11T10:00:01.000Z'),
    ];
    for (const [index, createdAt] of times.entries()) {
      await seedNotification(userId, {
        title: `N${index}`,
        createdAt,
        idempotencyKey: `page-${index}`,
      });
    }

    const page1 = await http()
      .get('/v1/notifications')
      .query({ limit: 2 })
      .set('X-User-Id', userId)
      .expect(200);

    expect(page1.body.items.map((item: { title: string }) => item.title)).toEqual(
      ['N0', 'N1'],
    );
    expect(page1.body.nextCursor).toBeTruthy();

    const page2 = await http()
      .get('/v1/notifications')
      .query({ limit: 2, cursor: page1.body.nextCursor })
      .set('X-User-Id', userId)
      .expect(200);

    expect(page2.body.items.map((item: { title: string }) => item.title)).toEqual(
      ['N2'],
    );
    expect(page2.body.nextCursor).toBeNull();

    const allIds = [
      ...page1.body.items.map((item: { id: string }) => item.id),
      ...page2.body.items.map((item: { id: string }) => item.id),
    ];
    expect(new Set(allIds).size).toBe(3);
  });

  it('keeps unread counter consistent with mark one and mark all', async () => {
    const userId = await createUser();
    const firstId = await seedNotification(userId, {
      title: 'A',
      idempotencyKey: 'c1',
    });
    await seedNotification(userId, { title: 'B', idempotencyKey: 'c2' });
    await seedNotification(userId, { title: 'C', idempotencyKey: 'c3' });

    const initial = await http()
      .get('/v1/notifications/unread-count')
      .set('X-User-Id', userId)
      .expect(200);
    expect(initial.body.unreadCount).toBe(3);

    await http()
      .patch(`/v1/notifications/${firstId}/read`)
      .set('X-User-Id', userId)
      .expect(200);

    const afterOne = await http()
      .get('/v1/notifications/unread-count')
      .set('X-User-Id', userId)
      .expect(200);
    expect(afterOne.body.unreadCount).toBe(2);

    const marked = await http()
      .post('/v1/notifications/read-all')
      .set('X-User-Id', userId)
      .expect(200);
    expect(marked.body.markedCount).toBe(2);

    const finalCount = await http()
      .get('/v1/notifications/unread-count')
      .set('X-User-Id', userId)
      .expect(200);
    expect(finalCount.body.unreadCount).toBe(0);
  });

  it('does not allow marking another user notification as read', async () => {
    const ownerId = await createUser('Owner');
    const otherId = await createUser('Other');
    const id = await seedNotification(ownerId);

    const response = await http()
      .patch(`/v1/notifications/${id}/read`)
      .set('X-User-Id', otherId)
      .expect(404);
    expect(response.body.code).toBe('NOT_FOUND');

    const stillUnread = await prisma.notification.findUniqueOrThrow({
      where: { id },
    });
    expect(stillUnread.readAt).toBeNull();
  });

  it('persists preferences and skips in-app create when disabled', async () => {
    const userId = await createUser();

    const defaults = await http()
      .get('/v1/notifications/preferences')
      .set('X-User-Id', userId)
      .expect(200);
    expect(defaults.body.items.length).toBeGreaterThan(0);
    expect(defaults.body.items.every((item: { isDefault: boolean }) => item.isDefault)).toBe(
      true,
    );

    await http()
      .put('/v1/notifications/preferences')
      .set('X-User-Id', userId)
      .send({
        items: [
          {
            eventType: 'ESTIMATE_CREATED',
            inAppEnabled: false,
            pushEnabled: true,
          },
        ],
      })
      .expect(200);

    const prefs = await http()
      .get('/v1/notifications/preferences')
      .set('X-User-Id', userId)
      .expect(200);
    const estimate = prefs.body.items.find(
      (item: { eventType: string }) => item.eventType === 'ESTIMATE_CREATED',
    );
    expect(estimate).toMatchObject({
      inAppEnabled: false,
      pushEnabled: true,
      isDefault: false,
    });

    const skipped = await notifications.create({
      userId,
      eventType: 'ESTIMATE_CREATED',
      title: 'Orçamento',
      body: 'Novo orçamento',
    });
    expect(skipped).toBeNull();
    expect(await prisma.notification.count({ where: { userId } })).toBe(0);

    expect(await notifications.isPushEnabled(userId, 'ESTIMATE_CREATED')).toBe(
      true,
    );
  });

  it('removes notifications when the account is deleted', async () => {
    const userId = await createUser();
    await seedNotification(userId);

    await http()
      .delete(`/v1/users/${userId}`)
      .set('X-User-Id', userId)
      .expect(204);

    expect(await prisma.notification.count()).toBe(0);
  });
});
