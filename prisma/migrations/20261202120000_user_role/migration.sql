-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'MECHANIC');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';

-- Backfill from existing isMechanic flag (ATP-55 / ATP-57)
UPDATE "User" SET "role" = 'MECHANIC' WHERE "isMechanic" = true;
