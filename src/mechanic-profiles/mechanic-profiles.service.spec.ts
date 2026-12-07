import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MECHANIC_PROFILE_ERROR } from './mechanic-profiles.constants';
import { MechanicProfilesService } from './mechanic-profiles.service';

describe('MechanicProfilesService', () => {
  let service: MechanicProfilesService;
  let prisma: {
    mechanicProfile: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    mechanicLink: {
      findFirst: jest.Mock;
    };
  };

  const profileRow = {
    id: 'profile_1',
    userId: 'mechanic_1',
    displayName: 'Oficina Centro',
    document: '11222333000181',
    documentType: 'CNPJ',
    phone: '+5511999999999',
    city: 'São Paulo',
    serviceAddress: 'Rua das Oficinas, 100',
    specialties: ['motor', 'freios'],
    description: 'Diagnóstico eletrônico',
    createdAt: new Date('2026-12-07T00:00:00.000Z'),
    updatedAt: new Date('2026-12-07T00:00:00.000Z'),
  };

  beforeEach(async () => {
    prisma = {
      mechanicProfile: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      mechanicLink: {
        findFirst: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MechanicProfilesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(MechanicProfilesService);
  });

  describe('create', () => {
    it('creates a professional profile', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue(null);
      prisma.mechanicProfile.create.mockResolvedValue(profileRow);

      const result = await service.create('mechanic_1', {
        displayName: 'Oficina Centro',
        document: '11222333000181',
        specialties: ['motor', 'freios'],
      });

      expect(result.displayName).toBe('Oficina Centro');
      expect(result.documentType).toBe('CNPJ');
      expect(prisma.mechanicProfile.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'mechanic_1',
          displayName: 'Oficina Centro',
          document: '11222333000181',
          documentType: 'CNPJ',
          specialties: ['motor', 'freios'],
        }),
      });
    });

    it('rejects when profile already exists', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue({ id: 'profile_1' });

      await expect(
        service.create('mechanic_1', { displayName: 'Oficina' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('maps document unique conflicts to 409', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue(null);
      prisma.mechanicProfile.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['document'] },
        }),
      );

      await expect(
        service.create('mechanic_1', {
          displayName: 'Oficina',
          document: '11222333000181',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('getMe / updateMe', () => {
    it('returns full profile for getMe', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue(profileRow);
      await expect(service.getMe('mechanic_1')).resolves.toMatchObject({
        id: 'profile_1',
        document: '11222333000181',
      });
    });

    it('throws PROFILE_NOT_FOUND when missing', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue(null);
      try {
        await service.getMe('mechanic_1');
        fail('expected NotFoundException');
      } catch (error) {
        expect(error).toBeInstanceOf(NotFoundException);
        expect((error as NotFoundException).getResponse()).toEqual({
          code: MECHANIC_PROFILE_ERROR.PROFILE_NOT_FOUND,
          message: 'Perfil profissional não encontrado',
        });
      }
    });

    it('patches fields and rejects null displayName', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue(profileRow);
      prisma.mechanicProfile.update.mockResolvedValue({
        ...profileRow,
        city: 'Campinas',
      });

      await expect(
        service.updateMe('mechanic_1', { city: 'Campinas' }),
      ).resolves.toMatchObject({ city: 'Campinas' });

      await expect(
        service.updateMe('mechanic_1', { displayName: null }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('clears specialties to empty array when null', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue(profileRow);
      prisma.mechanicProfile.update.mockResolvedValue({
        ...profileRow,
        specialties: [],
      });

      await service.updateMe('mechanic_1', { specialties: null });
      expect(prisma.mechanicProfile.update).toHaveBeenCalledWith({
        where: { userId: 'mechanic_1' },
        data: expect.objectContaining({ specialties: [] }),
      });
    });
  });

  describe('getByUserId visibility', () => {
    it('returns full profile for self', async () => {
      prisma.mechanicProfile.findUnique.mockResolvedValue(profileRow);
      const result = await service.getByUserId('mechanic_1', 'mechanic_1');
      expect(result).toHaveProperty('document', '11222333000181');
    });

    it('returns public profile for ACTIVE owner link', async () => {
      prisma.mechanicLink.findFirst.mockResolvedValue({ id: 'link_1' });
      prisma.mechanicProfile.findUnique.mockResolvedValue(profileRow);

      const result = await service.getByUserId('owner_1', 'mechanic_1');
      expect(result).not.toHaveProperty('document');
      expect(result).not.toHaveProperty('documentType');
      expect(result).toMatchObject({
        displayName: 'Oficina Centro',
        city: 'São Paulo',
      });
    });

    it('returns 404 without ACTIVE link', async () => {
      prisma.mechanicLink.findFirst.mockResolvedValue(null);
      await expect(
        service.getByUserId('owner_1', 'mechanic_1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
