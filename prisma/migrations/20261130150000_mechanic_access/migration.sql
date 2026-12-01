-- CreateEnum
CREATE TYPE "MechanicLinkStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isMechanic" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Maintenance" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "RepairEstimate" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- CreateTable
CREATE TABLE "MechanicInvite" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "redeemedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MechanicInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MechanicLink" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "mechanicId" TEXT NOT NULL,
    "status" "MechanicLinkStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "endedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MechanicLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MechanicVehicleGrant" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "MechanicVehicleGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MechanicInvite_codeHash_key" ON "MechanicInvite"("codeHash");

-- CreateIndex
CREATE INDEX "MechanicInvite_ownerId_idx" ON "MechanicInvite"("ownerId");

-- CreateIndex
CREATE INDEX "MechanicLink_ownerId_status_idx" ON "MechanicLink"("ownerId", "status");

-- CreateIndex
CREATE INDEX "MechanicLink_mechanicId_status_idx" ON "MechanicLink"("mechanicId", "status");

-- CreateIndex
CREATE INDEX "MechanicVehicleGrant_vehicleId_idx" ON "MechanicVehicleGrant"("vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "MechanicVehicleGrant_linkId_vehicleId_key" ON "MechanicVehicleGrant"("linkId", "vehicleId");

-- AddForeignKey
ALTER TABLE "MechanicInvite" ADD CONSTRAINT "MechanicInvite_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MechanicLink" ADD CONSTRAINT "MechanicLink_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MechanicLink" ADD CONSTRAINT "MechanicLink_mechanicId_fkey" FOREIGN KEY ("mechanicId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MechanicVehicleGrant" ADD CONSTRAINT "MechanicVehicleGrant_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "MechanicLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MechanicVehicleGrant" ADD CONSTRAINT "MechanicVehicleGrant_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Only one open (PENDING or ACTIVE) link per owner/mechanic pair (ATP-57).
-- Not expressible in schema.prisma; keep in sync with MechanicLink docs.
CREATE UNIQUE INDEX "MechanicLink_open_pair_key" ON "MechanicLink"("ownerId", "mechanicId")
WHERE "status" IN ('PENDING', 'ACTIVE');
