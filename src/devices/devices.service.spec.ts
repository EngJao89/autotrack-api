import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  DEVICE_DEACTIVATION_REASON,
  DEVICE_ERROR,
  MAX_ACTIVE_DEVICES_PER_USER,
} from './device.constants';
import { DevicesService } from './devices.service';

const TOKEN_A = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaa]';
const TOKEN_B = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbb]';

function deviceRow(
  overrides: Partial<{
    id: string;
    userId: string;
    pushToken: string;
    platform: 'IOS' | 'ANDROID' | 'WEB';
    deviceId: string | null;
    active: boolean;
    lastUsedAt: Date;
    createdAt: Date;
    updatedAt: Date;
  }> = {},
) {
  const now = new Date('2026-12-13T21:00:00.000Z');
  return {
    id: 'dev_1',
    userId: 'user_1',
    pushToken: TOKEN_A,
    platform: 'ANDROID' as const,
    deviceId: 'install-1',
    active: true,
    lastUsedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('DevicesService', () => {
  const tx = {
    pushDevice: {
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
  };

  const prisma = {
    pushDevice: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) =>
      fn(tx),
    ),
  };

  let service: DevicesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DevicesService(prisma as never);
  });

  describe('register', () => {
    it('rejects invalid Expo push token format', async () => {
      await expect(
        service.register('user_1', {
          pushToken: 'not-a-token',
          platform: 'ANDROID',
        }),
      ).rejects.toMatchObject({
        response: { code: DEVICE_ERROR.INVALID_PUSH_TOKEN },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('updates existing active device for the same user (idempotent)', async () => {
      const existing = deviceRow();
      tx.pushDevice.findFirst.mockResolvedValueOnce(existing);
      tx.pushDevice.update.mockResolvedValue(
        deviceRow({ platform: 'IOS', deviceId: 'install-2' }),
      );

      const result = await service.register('user_1', {
        pushToken: TOKEN_A,
        platform: 'IOS',
        deviceId: 'install-2',
      });

      expect(result.platform).toBe('IOS');
      expect(tx.pushDevice.update).toHaveBeenCalledWith({
        where: { id: 'dev_1' },
        data: expect.objectContaining({
          platform: 'IOS',
          deviceId: 'install-2',
        }),
      });
      expect(tx.pushDevice.create).not.toHaveBeenCalled();
    });

    it('reassigns token from another user and deactivates previous link', async () => {
      const other = deviceRow({ userId: 'user_other', id: 'dev_other' });
      tx.pushDevice.findFirst
        .mockResolvedValueOnce(other) // active by token
        .mockResolvedValueOnce(null); // inactive own
      tx.pushDevice.update.mockResolvedValue(other);
      tx.pushDevice.count.mockResolvedValue(0);
      tx.pushDevice.create.mockResolvedValue(
        deviceRow({ userId: 'user_1', id: 'dev_new' }),
      );

      const result = await service.register('user_1', {
        pushToken: TOKEN_A,
        platform: 'ANDROID',
        deviceId: 'install-1',
      });

      expect(tx.pushDevice.update).toHaveBeenCalledWith({
        where: { id: 'dev_other' },
        data: expect.objectContaining({
          active: false,
          deactivationReason: DEVICE_DEACTIVATION_REASON.REASSIGNED,
        }),
      });
      expect(tx.pushDevice.create).toHaveBeenCalled();
      expect(result.id).toBe('dev_new');
    });

    it('rejects when active device limit is exceeded', async () => {
      tx.pushDevice.findFirst.mockResolvedValueOnce(null);
      tx.pushDevice.count.mockResolvedValue(MAX_ACTIVE_DEVICES_PER_USER);

      await expect(
        service.register('user_1', {
          pushToken: TOKEN_B,
          platform: 'WEB',
        }),
      ).rejects.toMatchObject({
        response: { code: DEVICE_ERROR.DEVICE_LIMIT_EXCEEDED },
      });
    });
  });

  describe('unregister', () => {
    it('requires pushToken or deviceId', async () => {
      await expect(service.unregister('user_1', {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('deactivates matching active devices for logout', async () => {
      prisma.pushDevice.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.unregister('user_1', {
        pushToken: TOKEN_A,
      });

      expect(result.deactivated).toBe(1);
      expect(prisma.pushDevice.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          userId: 'user_1',
          active: true,
        }),
        data: expect.objectContaining({
          active: false,
          deactivationReason: DEVICE_DEACTIVATION_REASON.LOGOUT,
        }),
      });
    });
  });

  describe('remove', () => {
    it('returns 404 when device is not owned by the user', async () => {
      prisma.pushDevice.findFirst.mockResolvedValue(null);

      await expect(service.remove('user_1', 'dev_x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('deactivates an active owned device', async () => {
      prisma.pushDevice.findFirst.mockResolvedValue(deviceRow());
      prisma.pushDevice.update.mockResolvedValue(deviceRow({ active: false }));

      await service.remove('user_1', 'dev_1');

      expect(prisma.pushDevice.update).toHaveBeenCalledWith({
        where: { id: 'dev_1' },
        data: expect.objectContaining({
          active: false,
          deactivationReason: DEVICE_DEACTIVATION_REASON.USER_REMOVED,
        }),
      });
    });
  });

  describe('deactivateInvalidTokens / purgeInactive', () => {
    it('deactivates provider-invalid tokens', async () => {
      prisma.pushDevice.updateMany.mockResolvedValue({ count: 2 });

      const count = await service.deactivateInvalidTokens([TOKEN_A, TOKEN_B]);

      expect(count).toBe(2);
      expect(prisma.pushDevice.updateMany).toHaveBeenCalledWith({
        where: { pushToken: { in: [TOKEN_A, TOKEN_B] }, active: true },
        data: expect.objectContaining({
          deactivationReason: DEVICE_DEACTIVATION_REASON.PROVIDER_INVALID,
        }),
      });
    });

    it('purges inactive devices by lastUsedAt', async () => {
      prisma.pushDevice.updateMany.mockResolvedValue({ count: 3 });

      const count = await service.purgeInactive(90);

      expect(count).toBe(3);
      expect(prisma.pushDevice.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          active: true,
          lastUsedAt: expect.objectContaining({ lt: expect.any(Date) }),
        }),
        data: expect.objectContaining({
          deactivationReason: DEVICE_DEACTIVATION_REASON.INACTIVITY,
        }),
      });
    });
  });
});
