import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';

/**
 * Single source of truth for "who can see a vehicle" (ATP-57).
 *
 * A vehicle is accessible to:
 * - its owner (`Vehicle.userId`), or
 * - a mechanic with an ACTIVE link to the owner and a non-revoked grant for that vehicle.
 *
 * Revoking a link (status REVOKED) cuts access immediately because the link
 * status is part of the filter; grant rows are kept for history.
 */
function activeMechanicGrantFilter(
  mechanicId: string,
): Prisma.MechanicVehicleGrantWhereInput {
  return {
    revokedAt: null,
    link: { mechanicId, status: 'ACTIVE' },
  };
}

export function vehicleAccessWhere(userId: string): Prisma.VehicleWhereInput {
  return {
    OR: [
      { userId },
      { mechanicGrants: { some: activeMechanicGrantFilter(userId) } },
    ],
  };
}

/** Vehicles shared with the user as mechanic (not owned by them). */
export function sharedWithMechanicWhere(
  userId: string,
): Prisma.VehicleWhereInput {
  return {
    userId: { not: userId },
    mechanicGrants: { some: activeMechanicGrantFilter(userId) },
  };
}

/** Owner-only actions on records a mechanic can otherwise access (e.g. delete). */
export function ownerOnlyForbidden(): ForbiddenException {
  return new ForbiddenException({
    code: 'OWNER_ONLY',
    message: 'Apenas o proprietário do veículo pode executar esta ação',
  });
}
