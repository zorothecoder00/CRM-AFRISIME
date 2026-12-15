-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_ATTRIBUEE';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_RAPPEL';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_ECHEANCE_PROCHE';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_RETARD';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_SOUMISE';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_A_CORRIGER';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_VALIDEE';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_ESCALADE';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_SYNTHESE';

-- AlterTable
ALTER TABLE "ActivitySettings" ADD COLUMN     "escaladeApresHeures" INTEGER NOT NULL DEFAULT 48,
ADD COLUMN     "rappelAvantHeures" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "rappelProcheMinutes" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "synthesesActives" BOOLEAN NOT NULL DEFAULT true;
