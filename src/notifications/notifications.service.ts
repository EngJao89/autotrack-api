import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  NotificationPreferenceItemDto,
  NotificationPreferenceResponseDto,
} from './dto/notification-preference.dto';
import { ListNotificationsQueryDto } from './dto/list-notifications.query.dto';
import {
  MarkAllReadResponseDto,
  NotificationListResponseDto,
  NotificationResponseDto,
  UnreadCountResponseDto,
} from './dto/notification-response.dto';
import {
  decodeNotificationCursor,
  encodeNotificationCursor,
} from './notification-cursor';
import { NOTIFICATION_EVENT_CATALOG } from './notification-catalog';
import {
  NOTIFICATION_ERROR,
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_LIST_DEFAULT_LIMIT,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_RETENTION_DAYS,
  NotificationEventType,
  NotificationResourceType,
} from './notification.constants';

type NotificationRow = {
  id: string;
  userId: string;
  eventType: string;
  title: string;
  body: string;
  resourceType: string | null;
  resourceId: string | null;
  readAt: Date | null;
  createdAt: Date;
};

export type CreateNotificationInput = {
  userId: string;
  eventType: NotificationEventType;
  title: string;
  body: string;
  resourceType?: NotificationResourceType | null;
  resourceId?: string | null;
  actorId?: string | null;
  idempotencyKey?: string | null;
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Persistência usada pelo serviço de envio (ATP-64) e pelos testes.
   * Respeita preferência in-app: se desabilitada, não cria a linha.
   * Idempotente por `idempotencyKey` quando informado.
   */
  async create(
    input: CreateNotificationInput,
  ): Promise<NotificationResponseDto | null> {
    this.assertKnownEventType(input.eventType);

    const allowed = await this.isInAppEnabled(input.userId, input.eventType);
    if (!allowed) return null;

    if (input.idempotencyKey) {
      const existing = await this.prisma.notification.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing) {
        if (existing.userId !== input.userId) {
          throw new BadRequestException({
            code: 'BAD_REQUEST',
            message: 'Idempotency key already used for another user',
          });
        }
        return this.toResponse(existing);
      }
    }

    const created = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId ?? null,
        actorId: input.actorId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });
    return this.toResponse(created);
  }

  async list(
    userId: string,
    query: ListNotificationsQueryDto,
  ): Promise<NotificationListResponseDto> {
    const limit = query.limit ?? NOTIFICATION_LIST_DEFAULT_LIMIT;
    const where: Prisma.NotificationWhereInput = { userId };

    if (query.unreadOnly) {
      where.readAt = null;
    }

    if (query.cursor) {
      const cursor = decodeNotificationCursor(query.cursor);
      if (!cursor) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Invalid pagination cursor',
        });
      }
      where.AND = [
        {
          OR: [
            { createdAt: { lt: cursor.createdAt } },
            {
              createdAt: cursor.createdAt,
              id: { lt: cursor.id },
            },
          ],
        },
      ];
    }

    const rows = await this.prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeNotificationCursor({
            createdAt: last.createdAt,
            id: last.id,
          })
        : null;

    return {
      items: page.map((row) => this.toResponse(row)),
      nextCursor,
    };
  }

  async unreadCount(userId: string): Promise<UnreadCountResponseDto> {
    const unreadCount = await this.prisma.notification.count({
      where: { userId, readAt: null },
    });
    return { unreadCount };
  }

  async markRead(
    userId: string,
    id: string,
  ): Promise<NotificationResponseDto> {
    const existing = await this.prisma.notification.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Notification not found',
      });
    }

    if (existing.readAt) {
      return this.toResponse(existing);
    }

    const updated = await this.prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
    return this.toResponse(updated);
  }

  async markAllRead(userId: string): Promise<MarkAllReadResponseDto> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { markedCount: result.count };
  }

  async listPreferences(
    userId: string,
  ): Promise<NotificationPreferenceResponseDto[]> {
    const overrides = await this.prisma.notificationPreference.findMany({
      where: { userId },
    });
    const byType = new Map(
      overrides.map((row) => [row.eventType, row] as const),
    );

    return NOTIFICATION_EVENT_CATALOG.map((entry) => {
      const override = byType.get(entry.eventType);
      if (!override) {
        return {
          eventType: entry.eventType,
          inAppEnabled: entry.defaultInAppEnabled,
          pushEnabled: entry.defaultPushEnabled,
          isDefault: true,
        };
      }
      return {
        eventType: entry.eventType,
        inAppEnabled: override.inAppEnabled,
        pushEnabled: override.pushEnabled,
        isDefault: false,
      };
    });
  }

  async updatePreferences(
    userId: string,
    items: NotificationPreferenceItemDto[],
  ): Promise<NotificationPreferenceResponseDto[]> {
    for (const item of items) {
      this.assertKnownEventType(item.eventType);
    }

    await this.prisma.$transaction(
      items.map((item) =>
        this.prisma.notificationPreference.upsert({
          where: {
            userId_eventType: {
              userId,
              eventType: item.eventType,
            },
          },
          create: {
            userId,
            eventType: item.eventType,
            inAppEnabled: item.inAppEnabled,
            pushEnabled: item.pushEnabled,
          },
          update: {
            inAppEnabled: item.inAppEnabled,
            pushEnabled: item.pushEnabled,
          },
        }),
      ),
    );

    return this.listPreferences(userId);
  }

  /** Usado pelo serviço de envio (ATP-64) antes de disparar push. */
  async isPushEnabled(
    userId: string,
    eventType: NotificationEventType,
  ): Promise<boolean> {
    return this.resolveChannelEnabled(userId, eventType, 'push');
  }

  /** Usado ao persistir na caixa. */
  async isInAppEnabled(
    userId: string,
    eventType: NotificationEventType,
  ): Promise<boolean> {
    return this.resolveChannelEnabled(userId, eventType, 'inApp');
  }

  /**
   * Remove notificações além da retenção do catálogo.
   * Não apaga dados de negócio (veículos, reparos, vínculos).
   */
  async purgeExpired(now = new Date()): Promise<number> {
    const cutoff = new Date(now);
    cutoff.setUTCDate(cutoff.getUTCDate() - NOTIFICATION_RETENTION_DAYS);
    const result = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return result.count;
  }

  private async resolveChannelEnabled(
    userId: string,
    eventType: NotificationEventType,
    channel: 'inApp' | 'push',
  ): Promise<boolean> {
    this.assertKnownEventType(eventType);
    const catalog = NOTIFICATION_EVENT_CATALOG.find(
      (entry) => entry.eventType === eventType,
    )!;
    const override = await this.prisma.notificationPreference.findUnique({
      where: {
        userId_eventType: { userId, eventType },
      },
    });
    if (!override) {
      return channel === 'inApp'
        ? catalog.defaultInAppEnabled
        : catalog.defaultPushEnabled;
    }
    return channel === 'inApp' ? override.inAppEnabled : override.pushEnabled;
  }

  private assertKnownEventType(eventType: string): asserts eventType is NotificationEventType {
    if (
      !(NOTIFICATION_EVENT_TYPES as readonly string[]).includes(eventType)
    ) {
      throw new BadRequestException({
        code: NOTIFICATION_ERROR.UNKNOWN_EVENT_TYPE,
        message: `Unknown notification event type: ${eventType}`,
      });
    }
  }

  private toResponse(row: NotificationRow): NotificationResponseDto {
    const resource =
      row.resourceType &&
      row.resourceId &&
      (NOTIFICATION_RESOURCE_TYPES as readonly string[]).includes(
        row.resourceType,
      )
        ? {
            type: row.resourceType as NotificationResourceType,
            id: row.resourceId,
          }
        : null;

    return {
      id: row.id,
      type: row.eventType as NotificationEventType,
      title: row.title,
      body: row.body,
      resource,
      createdAt: row.createdAt,
      readAt: row.readAt,
    };
  }
}
