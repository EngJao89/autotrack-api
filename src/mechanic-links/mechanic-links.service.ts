import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  formatInviteCode,
  generateInviteCode,
  hashInviteCode,
  MECHANIC_INVITE_TTL_MS,
  normalizeInviteCode,
} from './invite-code';
import type { ListMechanicLinksQueryDto } from './dto/list-mechanic-links.query.dto';
import type {
  MechanicInviteResponseDto,
  MechanicLinkResponseDto,
} from './dto/mechanic-link-response.dto';

export const MECHANIC_LINK_ERROR = {
  MECHANIC_PROFILE_REQUIRED: 'MECHANIC_PROFILE_REQUIRED',
  INVALID_INVITE_CODE: 'INVALID_INVITE_CODE',
  SELF_LINK_NOT_ALLOWED: 'SELF_LINK_NOT_ALLOWED',
  MECHANIC_LINK_EXISTS: 'MECHANIC_LINK_EXISTS',
  INVALID_LINK_STATE: 'INVALID_LINK_STATE',
  VEHICLE_NOT_OWNED: 'VEHICLE_NOT_OWNED',
} as const;

const linkInclude = {
  owner: { select: { id: true, name: true } },
  mechanic: { select: { id: true, name: true } },
  grants: {
    where: { revokedAt: null },
    orderBy: { grantedAt: 'asc' as const },
    include: {
      vehicle: {
        select: {
          id: true,
          brand: true,
          model: true,
          year: true,
          licensePlate: true,
        },
      },
    },
  },
} satisfies Prisma.MechanicLinkInclude;

type LinkWithRelations = Prisma.MechanicLinkGetPayload<{
  include: typeof linkInclude;
}>;

@Injectable()
export class MechanicLinksService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Owner generates a single-use code (24 h). The plain code is returned once;
   * only its hash is stored.
   */
  async createInvite(ownerId: string): Promise<MechanicInviteResponseDto> {
    const code = generateInviteCode();
    const expiresAt = new Date(Date.now() + MECHANIC_INVITE_TTL_MS);

    await this.prisma.mechanicInvite.create({
      data: { ownerId, codeHash: hashInviteCode(code), expiresAt },
    });

    return { code: formatInviteCode(code), expiresAt };
  }

  /**
   * Mechanic redeems an owner's code → PENDING link. Owner must still approve
   * and pick vehicles (`acceptLink`), so the code alone grants no data access.
   */
  async requestLink(
    mechanicId: string,
    rawCode: string,
  ): Promise<MechanicLinkResponseDto> {
    const mechanic = await this.prisma.user.findUnique({
      where: { id: mechanicId },
      select: { role: true, isMechanic: true },
    });
    const isMechanic =
      mechanic?.role === 'MECHANIC' || mechanic?.isMechanic === true;
    if (!mechanic || !isMechanic) {
      throw new ForbiddenException({
        code: MECHANIC_LINK_ERROR.MECHANIC_PROFILE_REQUIRED,
        message:
          'Defina o papel MECHANIC (PATCH /v1/users/:id com role ou isMechanic) antes de solicitar vínculos',
      });
    }

    const now = new Date();
    const invite = await this.prisma.mechanicInvite.findUnique({
      where: { codeHash: hashInviteCode(normalizeInviteCode(rawCode)) },
    });
    if (!invite || invite.usedAt || invite.expiresAt <= now) {
      throw this.invalidInvite();
    }
    if (invite.ownerId === mechanicId) {
      throw new BadRequestException({
        code: MECHANIC_LINK_ERROR.SELF_LINK_NOT_ALLOWED,
        message: 'Você não pode solicitar vínculo com a própria conta',
      });
    }

    const open = await this.prisma.mechanicLink.findFirst({
      where: {
        ownerId: invite.ownerId,
        mechanicId,
        status: { in: ['PENDING', 'ACTIVE'] },
      },
    });
    if (open) {
      throw this.linkExists();
    }

    try {
      const link = await this.prisma.$transaction(async (tx) => {
        // Atomic single-use: only one request can flip usedAt from null.
        const consumed = await tx.mechanicInvite.updateMany({
          where: { id: invite.id, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now, redeemedById: mechanicId },
        });
        if (consumed.count !== 1) {
          throw this.invalidInvite();
        }

        return tx.mechanicLink.create({
          data: {
            ownerId: invite.ownerId,
            mechanicId,
            requestedById: mechanicId,
            status: 'PENDING',
          },
          include: linkInclude,
        });
      });

      return this.toResponse(link, mechanicId);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.linkExists();
      }
      throw error;
    }
  }

  /** Links where the user is owner or mechanic. */
  async listLinks(
    actorId: string,
    query: ListMechanicLinksQueryDto,
  ): Promise<MechanicLinkResponseDto[]> {
    const links = await this.prisma.mechanicLink.findMany({
      where: {
        OR: [{ ownerId: actorId }, { mechanicId: actorId }],
        ...(query.status ? { status: query.status } : {}),
      },
      include: linkInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return links.map((link) => this.toResponse(link, actorId));
  }

  async getLink(actorId: string, id: string): Promise<MechanicLinkResponseDto> {
    const link = await this.findParticipantLinkOrThrow(actorId, id);
    return this.toResponse(link, actorId);
  }

  /** Owner approves a PENDING request and grants the chosen vehicles. */
  async acceptLink(
    ownerId: string,
    id: string,
    vehicleIds: string[],
  ): Promise<MechanicLinkResponseDto> {
    const link = await this.findOwnerLinkOrThrow(ownerId, id);
    const uniqueIds = [...new Set(vehicleIds)];
    await this.assertOwnedVehicles(ownerId, uniqueIds);

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.mechanicLink.updateMany({
        where: { id: link.id, status: 'PENDING' },
        data: { status: 'ACTIVE', respondedAt: now },
      });
      if (claimed.count !== 1) {
        throw this.invalidState('Somente vínculos pendentes podem ser aceitos');
      }
      await this.upsertGrants(tx, link.id, uniqueIds, now);
    });

    return this.getLink(ownerId, id);
  }

  /** Owner declines a PENDING request. History is kept (status REVOKED). */
  async rejectLink(
    ownerId: string,
    id: string,
  ): Promise<MechanicLinkResponseDto> {
    const link = await this.findOwnerLinkOrThrow(ownerId, id);
    if (link.status !== 'PENDING') {
      throw this.invalidState('Somente vínculos pendentes podem ser recusados');
    }
    await this.endLink(link.id, ownerId, 'PENDING');
    return this.getLink(ownerId, id);
  }

  /** Either side ends the link (mechanic cancels a PENDING request, or revokes ACTIVE). */
  async revokeLink(
    actorId: string,
    id: string,
  ): Promise<MechanicLinkResponseDto> {
    const link = await this.findParticipantLinkOrThrow(actorId, id);
    if (link.status === 'REVOKED') {
      throw this.invalidState('Este vínculo já foi encerrado');
    }
    await this.endLink(link.id, actorId, link.status);
    return this.getLink(actorId, id);
  }

  /** Owner grants more vehicles on an ACTIVE link. */
  async addVehicles(
    ownerId: string,
    id: string,
    vehicleIds: string[],
  ): Promise<MechanicLinkResponseDto> {
    const link = await this.findOwnerLinkOrThrow(ownerId, id);
    if (link.status !== 'ACTIVE') {
      throw this.invalidState(
        'Veículos só podem ser concedidos em vínculos ativos',
      );
    }
    const uniqueIds = [...new Set(vehicleIds)];
    await this.assertOwnedVehicles(ownerId, uniqueIds);

    await this.prisma.$transaction(async (tx) => {
      await this.upsertGrants(tx, link.id, uniqueIds, new Date());
    });

    return this.getLink(ownerId, id);
  }

  /** Owner withdraws one vehicle. The grant row is kept, marked revokedAt. */
  async removeVehicle(
    ownerId: string,
    id: string,
    vehicleId: string,
  ): Promise<void> {
    const link = await this.findOwnerLinkOrThrow(ownerId, id);
    const grant = await this.prisma.mechanicVehicleGrant.findFirst({
      where: { linkId: link.id, vehicleId, revokedAt: null },
    });
    if (!grant) {
      throw new NotFoundException('Vehicle grant not found');
    }
    await this.prisma.mechanicVehicleGrant.update({
      where: { id: grant.id },
      data: { revokedAt: new Date() },
    });
  }

  private async endLink(
    linkId: string,
    actorId: string,
    fromStatus: 'PENDING' | 'ACTIVE' | 'REVOKED',
  ): Promise<void> {
    const now = new Date();
    const result = await this.prisma.mechanicLink.updateMany({
      where: { id: linkId, status: fromStatus },
      data: { status: 'REVOKED', endedAt: now, endedById: actorId },
    });
    if (result.count !== 1) {
      throw this.invalidState(
        'O estado do vínculo mudou; atualize e tente novamente',
      );
    }
  }

  private async upsertGrants(
    tx: Prisma.TransactionClient,
    linkId: string,
    vehicleIds: string[],
    now: Date,
  ): Promise<void> {
    for (const vehicleId of vehicleIds) {
      await tx.mechanicVehicleGrant.upsert({
        where: { linkId_vehicleId: { linkId, vehicleId } },
        create: { linkId, vehicleId, grantedAt: now },
        update: { revokedAt: null, grantedAt: now },
      });
    }
  }

  private async assertOwnedVehicles(
    ownerId: string,
    vehicleIds: string[],
  ): Promise<void> {
    const owned = await this.prisma.vehicle.count({
      where: { id: { in: vehicleIds }, userId: ownerId },
    });
    if (owned !== vehicleIds.length) {
      throw new BadRequestException({
        code: MECHANIC_LINK_ERROR.VEHICLE_NOT_OWNED,
        message: 'Um ou mais veículos não pertencem ao proprietário',
      });
    }
  }

  /** Participants only; non-participants get 404 (no existence leak). */
  private async findParticipantLinkOrThrow(
    actorId: string,
    id: string,
  ): Promise<LinkWithRelations> {
    const link = await this.prisma.mechanicLink.findFirst({
      where: { id, OR: [{ ownerId: actorId }, { mechanicId: actorId }] },
      include: linkInclude,
    });
    if (!link) {
      throw new NotFoundException('Mechanic link not found');
    }
    return link;
  }

  private async findOwnerLinkOrThrow(
    ownerId: string,
    id: string,
  ): Promise<LinkWithRelations> {
    const link = await this.prisma.mechanicLink.findFirst({
      where: { id, ownerId },
      include: linkInclude,
    });
    if (!link) {
      throw new NotFoundException('Mechanic link not found');
    }
    return link;
  }

  private toResponse(
    link: LinkWithRelations,
    actorId: string,
  ): MechanicLinkResponseDto {
    return {
      id: link.id,
      status: link.status,
      myRole: link.ownerId === actorId ? 'OWNER' : 'MECHANIC',
      owner: { id: link.owner.id, name: link.owner.name },
      mechanic: { id: link.mechanic.id, name: link.mechanic.name },
      requestedById: link.requestedById,
      vehicles: link.grants.map((grant) => grant.vehicle),
      respondedAt: link.respondedAt,
      endedAt: link.endedAt,
      endedById: link.endedById,
      createdAt: link.createdAt,
      updatedAt: link.updatedAt,
    };
  }

  private invalidInvite(): BadRequestException {
    return new BadRequestException({
      code: MECHANIC_LINK_ERROR.INVALID_INVITE_CODE,
      message: 'Código de convite inválido, expirado ou já utilizado',
    });
  }

  private linkExists(): ConflictException {
    return new ConflictException({
      code: MECHANIC_LINK_ERROR.MECHANIC_LINK_EXISTS,
      message: 'Já existe um vínculo pendente ou ativo entre estas contas',
    });
  }

  private invalidState(message: string): ConflictException {
    return new ConflictException({
      code: MECHANIC_LINK_ERROR.INVALID_LINK_STATE,
      message,
    });
  }
}
