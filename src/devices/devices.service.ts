import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEVICE_DEACTIVATION_REASON,
  DEVICE_ERROR,
  DEVICE_INACTIVITY_DAYS,
  DeviceDeactivationReason,
  EXPO_PUSH_TOKEN_PATTERN,
  MAX_ACTIVE_DEVICES_PER_USER,
  PushPlatform,
} from './device.constants';
import {
  DeviceListResponseDto,
  DeviceResponseDto,
  UnregisterDeviceResponseDto,
} from './dto/device-response.dto';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { UnregisterDeviceDto } from './dto/unregister-device.dto';

type PushDeviceRow = {
  id: string;
  userId: string;
  pushToken: string;
  platform: PushPlatform;
  deviceId: string | null;
  active: boolean;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Registra ou atualiza o dispositivo do usuário autenticado (idempotente).
   * - Mesmo token + mesmo usuário → atualiza plataforma/deviceId e lastUsedAt.
   * - Token ativo de outro usuário → desativa o vínculo anterior e cria/reativa para o atual.
   * - Nunca confia em userId enviado pelo cliente.
   */
  async register(
    userId: string,
    dto: RegisterDeviceDto,
  ): Promise<DeviceResponseDto> {
    const pushToken = dto.pushToken.trim();
    this.assertValidPushToken(pushToken);
    const deviceId = dto.deviceId?.trim() || null;
    const platform = dto.platform;

    return this.prisma.$transaction(async (tx) => {
      const existingActive = await tx.pushDevice.findFirst({
        where: { pushToken, active: true },
      });

      if (existingActive && existingActive.userId === userId) {
        const updated = await tx.pushDevice.update({
          where: { id: existingActive.id },
          data: {
            platform,
            deviceId: deviceId ?? existingActive.deviceId,
            lastUsedAt: new Date(),
          },
        });
        return this.toResponse(updated);
      }

      if (existingActive && existingActive.userId !== userId) {
        await tx.pushDevice.update({
          where: { id: existingActive.id },
          data: {
            active: false,
            deactivatedAt: new Date(),
            deactivationReason: DEVICE_DEACTIVATION_REASON.REASSIGNED,
          },
        });
      }

      const activeCount = await tx.pushDevice.count({
        where: { userId, active: true },
      });
      if (activeCount >= MAX_ACTIVE_DEVICES_PER_USER) {
        throw new BadRequestException({
          code: DEVICE_ERROR.DEVICE_LIMIT_EXCEEDED,
          message: `Maximum of ${MAX_ACTIVE_DEVICES_PER_USER} active devices per user`,
        });
      }

      // Reativa linha inativa do mesmo usuário+token se existir; senão cria.
      const inactiveOwn = await tx.pushDevice.findFirst({
        where: { userId, pushToken, active: false },
        orderBy: { updatedAt: 'desc' },
      });

      if (inactiveOwn) {
        const reactivated = await tx.pushDevice.update({
          where: { id: inactiveOwn.id },
          data: {
            platform,
            deviceId,
            active: true,
            lastUsedAt: new Date(),
            deactivatedAt: null,
            deactivationReason: null,
          },
        });
        return this.toResponse(reactivated);
      }

      try {
        const created = await tx.pushDevice.create({
          data: {
            userId,
            pushToken,
            platform,
            deviceId,
            active: true,
            lastUsedAt: new Date(),
          },
        });
        return this.toResponse(created);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          // Corrida rara no índice parcial: reconsulta e trata como update.
          const raced = await tx.pushDevice.findFirst({
            where: { pushToken, active: true },
          });
          if (raced?.userId === userId) {
            const updated = await tx.pushDevice.update({
              where: { id: raced.id },
              data: {
                platform,
                deviceId: deviceId ?? raced.deviceId,
                lastUsedAt: new Date(),
              },
            });
            return this.toResponse(updated);
          }
        }
        throw error;
      }
    });
  }

  async listActive(userId: string): Promise<DeviceListResponseDto> {
    const rows = await this.prisma.pushDevice.findMany({
      where: { userId, active: true },
      orderBy: { lastUsedAt: 'desc' },
    });
    return { items: rows.map((row) => this.toResponse(row)) };
  }

  /**
   * Desativa dispositivo do ator (logout). Idempotente: 0 se já inativo/ausente.
   */
  async unregister(
    userId: string,
    dto: UnregisterDeviceDto,
  ): Promise<UnregisterDeviceResponseDto> {
    if (!dto.pushToken && !dto.deviceId) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Informe pushToken e/ou deviceId',
      });
    }

    const where: Prisma.PushDeviceWhereInput = {
      userId,
      active: true,
      OR: [
        ...(dto.pushToken ? [{ pushToken: dto.pushToken.trim() }] : []),
        ...(dto.deviceId ? [{ deviceId: dto.deviceId.trim() }] : []),
      ],
    };

    const result = await this.deactivateMany(
      where,
      DEVICE_DEACTIVATION_REASON.LOGOUT,
    );
    return { deactivated: result };
  }

  /**
   * Remove (desativa) por id — somente dono. Idempotente se já inativo → 404
   * apenas quando não existe ou não pertence ao usuário.
   */
  async remove(userId: string, id: string): Promise<void> {
    const device = await this.prisma.pushDevice.findFirst({
      where: { id, userId },
    });
    if (!device) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Device not found',
      });
    }
    if (!device.active) {
      return;
    }
    await this.prisma.pushDevice.update({
      where: { id: device.id },
      data: {
        active: false,
        deactivatedAt: new Date(),
        deactivationReason: DEVICE_DEACTIVATION_REASON.USER_REMOVED,
      },
    });
  }

  /**
   * Tokens ativos do usuário para o serviço de envio (ATP-64).
   */
  async listActiveTokens(userId: string): Promise<string[]> {
    const rows = await this.prisma.pushDevice.findMany({
      where: { userId, active: true },
      select: { pushToken: true },
    });
    return rows.map((r) => r.pushToken);
  }

  /**
   * Desativa tokens invalidados pelo provedor (recibos Expo DeviceNotRegistered etc.).
   */
  async deactivateInvalidTokens(tokens: string[]): Promise<number> {
    const unique = [...new Set(tokens.map((t) => t.trim()).filter(Boolean))];
    if (unique.length === 0) return 0;
    return this.deactivateMany(
      { pushToken: { in: unique }, active: true },
      DEVICE_DEACTIVATION_REASON.PROVIDER_INVALID,
    );
  }

  /**
   * Limpeza por inatividade: desativa dispositivos ativos sem uso há N dias.
   */
  async purgeInactive(
    inactivityDays: number = DEVICE_INACTIVITY_DAYS,
  ): Promise<number> {
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - inactivityDays);
    return this.deactivateMany(
      { active: true, lastUsedAt: { lt: cutoff } },
      DEVICE_DEACTIVATION_REASON.INACTIVITY,
    );
  }

  private async deactivateMany(
    where: Prisma.PushDeviceWhereInput,
    reason: DeviceDeactivationReason,
  ): Promise<number> {
    const result = await this.prisma.pushDevice.updateMany({
      where,
      data: {
        active: false,
        deactivatedAt: new Date(),
        deactivationReason: reason,
      },
    });
    return result.count;
  }

  private assertValidPushToken(pushToken: string): void {
    if (!EXPO_PUSH_TOKEN_PATTERN.test(pushToken)) {
      throw new BadRequestException({
        code: DEVICE_ERROR.INVALID_PUSH_TOKEN,
        message:
          'Invalid Expo push token format (expected ExponentPushToken[…] or ExpoPushToken[…])',
      });
    }
  }

  private toResponse(row: PushDeviceRow): DeviceResponseDto {
    return {
      id: row.id,
      pushToken: row.pushToken,
      platform: row.platform,
      deviceId: row.deviceId,
      active: row.active,
      lastUsedAt: row.lastUsedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
