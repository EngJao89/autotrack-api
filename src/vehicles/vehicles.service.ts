import { Injectable, NotFoundException } from '@nestjs/common';
import {
  sharedWithMechanicWhere,
  vehicleAccessWhere,
} from '../common/access/vehicle-access';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VehicleResponseDto } from './dto/vehicle-response.dto';

@Injectable()
export class VehiclesService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, dto: CreateVehicleDto): Promise<VehicleResponseDto> {
    return this.prisma.vehicle.create({
      data: {
        userId,
        brand: dto.brand,
        model: dto.model,
        version: dto.version,
        year: dto.year,
        licensePlate: dto.licensePlate,
        color: dto.color,
        fuelType: dto.fuelType,
        odometerKm: dto.odometerKm,
      },
    });
  }

  /** Owner's own vehicles only (the owner's garage). */
  findAllForUser(userId: string): Promise<VehicleResponseDto[]> {
    return this.prisma.vehicle.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Vehicles a mechanic can work on through ACTIVE links (ATP-57). */
  findSharedForUser(userId: string): Promise<VehicleResponseDto[]> {
    return this.prisma.vehicle.findMany({
      where: sharedWithMechanicWhere(userId),
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Owner or mechanic with an active grant. */
  async findOneForUser(
    userId: string,
    id: string,
  ): Promise<VehicleResponseDto> {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, ...vehicleAccessWhere(userId) },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }

  async isOwner(userId: string, vehicleId: string): Promise<boolean> {
    const count = await this.prisma.vehicle.count({
      where: { id: vehicleId, userId },
    });
    return count > 0;
  }

  /** Owner-only mutations: mechanics never change vehicle data. */
  async updateForUser(
    userId: string,
    id: string,
    dto: UpdateVehicleDto,
  ): Promise<VehicleResponseDto> {
    await this.findOwnedOrThrow(userId, id);

    return this.prisma.vehicle.update({
      where: { id },
      data: {
        brand: dto.brand,
        model: dto.model,
        version: dto.version,
        year: dto.year,
        licensePlate: dto.licensePlate,
        color: dto.color,
        fuelType: dto.fuelType,
        odometerKm: dto.odometerKm,
      },
    });
  }

  async removeForUser(userId: string, id: string): Promise<void> {
    await this.findOwnedOrThrow(userId, id);
    await this.prisma.vehicle.delete({ where: { id } });
  }

  private async findOwnedOrThrow(
    userId: string,
    id: string,
  ): Promise<VehicleResponseDto> {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, userId },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }
}
