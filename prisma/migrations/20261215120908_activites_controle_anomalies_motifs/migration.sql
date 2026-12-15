-- CreateEnum
CREATE TYPE "ActivityMotifStatut" AS ENUM ('EN_ATTENTE', 'ACCEPTE', 'REFUSE');

-- CreateEnum
CREATE TYPE "ActivityAnomalyGravite" AS ENUM ('MINEURE', 'MAJEURE', 'CRITIQUE');

-- CreateEnum
CREATE TYPE "ActivityAnomalyStatut" AS ENUM ('OUVERTE', 'EN_TRAITEMENT', 'RESOLUE', 'CLASSEE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_ANOMALIE';
ALTER TYPE "NotificationType" ADD VALUE 'ACTIVITE_NON_REALISEE';

-- AlterTable
ALTER TABLE "ActivityInstance" ADD COLUMN     "motifDecisionCommentaire" TEXT,
ADD COLUMN     "motifDecisionLe" TIMESTAMP(3),
ADD COLUMN     "motifDecisionParId" TEXT,
ADD COLUMN     "motifStatut" "ActivityMotifStatut";

-- CreateTable
CREATE TABLE "ActivityAnomaly" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "gravite" "ActivityAnomalyGravite" NOT NULL DEFAULT 'MAJEURE',
    "description" TEXT NOT NULL,
    "statut" "ActivityAnomalyStatut" NOT NULL DEFAULT 'OUVERTE',
    "signaleParId" TEXT NOT NULL,
    "reponse" TEXT,
    "traiteParId" TEXT,
    "traiteLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityAnomaly_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActivityAnomaly_instanceId_idx" ON "ActivityAnomaly"("instanceId");

-- CreateIndex
CREATE INDEX "ActivityAnomaly_statut_idx" ON "ActivityAnomaly"("statut");

-- AddForeignKey
ALTER TABLE "ActivityInstance" ADD CONSTRAINT "ActivityInstance_motifDecisionParId_fkey" FOREIGN KEY ("motifDecisionParId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAnomaly" ADD CONSTRAINT "ActivityAnomaly_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "ActivityInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAnomaly" ADD CONSTRAINT "ActivityAnomaly_signaleParId_fkey" FOREIGN KEY ("signaleParId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAnomaly" ADD CONSTRAINT "ActivityAnomaly_traiteParId_fkey" FOREIGN KEY ("traiteParId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
