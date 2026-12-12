import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NOTIFICATION_EVENT_TYPES } from './notification.constants';
import { encodeNotificationCursor } from './notification-cursor';

describe('NotificationsService', () => {
  const prisma = {
    notification: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      count: jest.fn(),
      deleteMany: jest.fn(),
    },
    notificationPreference: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  let service: NotificationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationsService(prisma as never);
  });

  describe('create', () => {
    it('skips persistence when in-app preference is disabled', async () => {
      prisma.notificationPreference.findUnique.mockResolvedValue({
        inAppEnabled: false,
        pushEnabled: true,
      });

      const result = await service.create({
        userId: 'u1',
        eventType: 'MECHANIC_LINK_REQUESTED',
        title: 'Pedido',
        body: 'Corpo',
      });

      expect(result).toBeNull();
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });

    it('returns existing row for the same idempotency key', async () => {
      prisma.notificationPreference.findUnique.mockResolvedValue(null);
      prisma.notification.findUnique.mockResolvedValue({
        id: 'n1',
        userId: 'u1',
        eventType: 'ESTIMATE_CREATED',
        title: 'Orçamento',
        body: 'Novo',
        resourceType: 'estimate',
        resourceId: 'e1',
        readAt: null,
        createdAt: new Date('2026-12-11T10:00:00.000Z'),
      });

      const result = await service.create({
        userId: 'u1',
        eventType: 'ESTIMATE_CREATED',
        title: 'Orçamento',
        body: 'Novo',
        idempotencyKey: 'key-1',
      });

      expect(result?.id).toBe('n1');
      expect(prisma.notification.create).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('returns nextCursor when there is another page', async () => {
      const t1 = new Date('2026-12-11T12:00:00.000Z');
      const t2 = new Date('2026-12-11T11:00:00.000Z');
      prisma.notification.findMany.mockResolvedValue([
        {
          id: 'a',
          userId: 'u1',
          eventType: 'MAINTENANCE_CREATED',
          title: 'A',
          body: 'A',
          resourceType: null,
          resourceId: null,
          readAt: null,
          createdAt: t1,
        },
        {
          id: 'b',
          userId: 'u1',
          eventType: 'MAINTENANCE_CREATED',
          title: 'B',
          body: 'B',
          resourceType: null,
          resourceId: null,
          readAt: null,
          createdAt: t2,
        },
      ]);

      const result = await service.list('u1', { limit: 1 });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe('a');
      expect(result.nextCursor).toBe(
        encodeNotificationCursor({ createdAt: t1, id: 'a' }),
      );
    });

    it('rejects invalid cursor', async () => {
      await expect(
        service.list('u1', { cursor: '%%%' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('markRead', () => {
    it('404 when notification belongs to another user', async () => {
      prisma.notification.findFirst.mockResolvedValue(null);
      await expect(service.markRead('u1', 'n1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('is idempotent when already read', async () => {
      const row = {
        id: 'n1',
        userId: 'u1',
        eventType: 'MECHANIC_LINK_ACCEPTED',
        title: 'Ok',
        body: 'Ok',
        resourceType: 'mechanic_link',
        resourceId: 'l1',
        readAt: new Date('2026-12-11T09:00:00.000Z'),
        createdAt: new Date('2026-12-11T08:00:00.000Z'),
      };
      prisma.notification.findFirst.mockResolvedValue(row);

      const result = await service.markRead('u1', 'n1');
      expect(result.readAt).toEqual(row.readAt);
      expect(prisma.notification.update).not.toHaveBeenCalled();
    });
  });

  describe('preferences', () => {
    it('merges catalog defaults with overrides', async () => {
      prisma.notificationPreference.findMany.mockResolvedValue([
        {
          eventType: 'MECHANIC_LINK_REQUESTED',
          inAppEnabled: true,
          pushEnabled: false,
        },
      ]);

      const items = await service.listPreferences('u1');
      expect(items).toHaveLength(NOTIFICATION_EVENT_TYPES.length);

      const overridden = items.find(
        (item) => item.eventType === 'MECHANIC_LINK_REQUESTED',
      );
      expect(overridden).toEqual({
        eventType: 'MECHANIC_LINK_REQUESTED',
        inAppEnabled: true,
        pushEnabled: false,
        isDefault: false,
      });

      const defaults = items.filter((item) => item.isDefault);
      expect(defaults.length).toBe(NOTIFICATION_EVENT_TYPES.length - 1);
    });
  });
});
