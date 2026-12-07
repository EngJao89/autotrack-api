import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { resolveDocumentType } from '../users/utils/brazilian-documents';
import type { CreateMechanicProfileDto } from './dto/create-mechanic-profile.dto';
import type {
  MechanicProfilePublicResponseDto,
  MechanicProfileResponseDto,
} from './dto/mechanic-profile-response.dto';
import type { UpdateMechanicProfileDto } from './dto/update-mechanic-profile.dto';
import { MECHANIC_PROFILE_ERROR } from './mechanic-profiles.constants';

type MechanicProfileRow = {
  id: string;
  userId: string;
  displayName: string;
  document: string | null;
  documentType: string | null;
  phone: string | null;
  city: string | null;
  serviceAddress: string | null;
  specialties: string[];
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class MechanicProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    dto: CreateMechanicProfileDto,
  ): Promise<MechanicProfileResponseDto> {
    const existing = await this.prisma.mechanicProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: MECHANIC_PROFILE_ERROR.PROFILE_ALREADY_EXISTS,
        message: 'Perfil profissional já existe para este usuário',
      });
    }

    try {
      const created = await this.prisma.mechanicProfile.create({
        data: {
          userId,
          displayName: dto.displayName,
          document: dto.document ?? null,
          documentType: this.resolveTypeForWrite(
            dto.document,
            dto.documentType,
          ),
          phone: dto.phone ?? null,
          city: dto.city ?? null,
          serviceAddress: dto.serviceAddress ?? null,
          specialties: dto.specialties ?? [],
          description: dto.description ?? null,
        },
      });
      return this.toFull(created);
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  async getMe(userId: string): Promise<MechanicProfileResponseDto> {
    const profile = await this.prisma.mechanicProfile.findUnique({
      where: { userId },
    });
    if (!profile) {
      throw this.notFound();
    }
    return this.toFull(profile);
  }

  async updateMe(
    userId: string,
    dto: UpdateMechanicProfileDto,
  ): Promise<MechanicProfileResponseDto> {
    const existing = await this.prisma.mechanicProfile.findUnique({
      where: { userId },
    });
    if (!existing) {
      throw this.notFound();
    }

    const data: Prisma.MechanicProfileUpdateInput = {};

    if (dto.displayName !== undefined) {
      if (dto.displayName === null) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'displayName não pode ser nulo',
        });
      }
      data.displayName = dto.displayName;
    }
    if (dto.document !== undefined) data.document = dto.document;
    if (dto.documentType !== undefined || dto.document !== undefined) {
      data.documentType = this.resolveTypeForWrite(
        dto.document,
        dto.documentType,
        dto.document === undefined,
      );
    }
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.city !== undefined) data.city = dto.city;
    if (dto.serviceAddress !== undefined) {
      data.serviceAddress = dto.serviceAddress;
    }
    if (dto.specialties !== undefined) {
      data.specialties = dto.specialties ?? [];
    }
    if (dto.description !== undefined) data.description = dto.description;

    try {
      const updated = await this.prisma.mechanicProfile.update({
        where: { userId },
        data,
      });
      return this.toFull(updated);
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  /**
   * Self → full profile. Owner with ACTIVE link → public view.
   * Everyone else (or missing profile) → 404.
   */
  async getByUserId(
    actorId: string,
    targetUserId: string,
  ): Promise<
    MechanicProfileResponseDto | MechanicProfilePublicResponseDto
  > {
    if (actorId === targetUserId) {
      return this.getMe(actorId);
    }

    const link = await this.prisma.mechanicLink.findFirst({
      where: {
        ownerId: actorId,
        mechanicId: targetUserId,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    if (!link) {
      throw this.notFound();
    }

    const profile = await this.prisma.mechanicProfile.findUnique({
      where: { userId: targetUserId },
    });
    if (!profile) {
      throw this.notFound();
    }

    return this.toPublic(profile);
  }

  private toFull(profile: MechanicProfileRow): MechanicProfileResponseDto {
    return {
      id: profile.id,
      userId: profile.userId,
      displayName: profile.displayName,
      document: profile.document,
      documentType: profile.documentType,
      phone: profile.phone,
      city: profile.city,
      serviceAddress: profile.serviceAddress,
      specialties: profile.specialties,
      description: profile.description,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  private toPublic(
    profile: MechanicProfileRow,
  ): MechanicProfilePublicResponseDto {
    return {
      id: profile.id,
      userId: profile.userId,
      displayName: profile.displayName,
      phone: profile.phone,
      city: profile.city,
      serviceAddress: profile.serviceAddress,
      specialties: profile.specialties,
      description: profile.description,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  private resolveTypeForWrite(
    document?: string | null,
    documentType?: string | null,
    keepExistingWhenDocumentOmitted = false,
  ): string | null | undefined {
    if (keepExistingWhenDocumentOmitted && document === undefined) {
      return documentType;
    }

    if (document === null) {
      return null;
    }

    if (typeof document === 'string') {
      return resolveDocumentType(document, documentType);
    }

    return documentType ?? null;
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: MECHANIC_PROFILE_ERROR.PROFILE_NOT_FOUND,
      message: 'Perfil profissional não encontrado',
    });
  }

  private rethrowUniqueConflict(error: unknown): void {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    ) {
      return;
    }

    const targetHint =
      `${JSON.stringify(error.meta ?? {})} ${error.message}`.toLowerCase();

    if (targetHint.includes('userid')) {
      throw new ConflictException({
        code: MECHANIC_PROFILE_ERROR.PROFILE_ALREADY_EXISTS,
        message: 'Perfil profissional já existe para este usuário',
      });
    }
    if (targetHint.includes('document')) {
      throw new ConflictException('Document already in use');
    }

    throw new ConflictException('Unique constraint violation');
  }
}
