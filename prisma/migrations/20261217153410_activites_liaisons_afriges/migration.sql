-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityLienDonnees" ADD VALUE 'AFRIGES_CAISSE';
ALTER TYPE "ActivityLienDonnees" ADD VALUE 'AFRIGES_VENTES';
ALTER TYPE "ActivityLienDonnees" ADD VALUE 'AFRIGES_STOCK';
ALTER TYPE "ActivityLienDonnees" ADD VALUE 'AFRIGES_CREDIT';

-- AlterTable
ALTER TABLE "ActivityTemplate" ADD COLUMN     "afrigesPointDeVente" TEXT;
