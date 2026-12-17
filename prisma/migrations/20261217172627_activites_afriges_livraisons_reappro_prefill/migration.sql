-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityLienDonnees" ADD VALUE 'AFRIGES_LIVRAISONS';
ALTER TYPE "ActivityLienDonnees" ADD VALUE 'AFRIGES_REAPPRO';

-- AlterTable
ALTER TABLE "ActivityChecklistStep" ADD COLUMN     "cleAfriges" TEXT;

-- AlterTable
ALTER TABLE "ActivityInstanceStep" ADD COLUMN     "cleAfriges" TEXT;
