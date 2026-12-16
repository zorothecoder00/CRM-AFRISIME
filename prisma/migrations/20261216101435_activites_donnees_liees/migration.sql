-- Activités récurrentes : données liées (CRM, demandes) et demandes créées depuis une activité.
-- CreateEnum
CREATE TYPE "ActivityLienDonnees" AS ENUM ('AUCUNE', 'CRM_PIPELINE', 'CRM_RECLAMATIONS', 'DEMANDES_ACHAT');

-- AlterTable
ALTER TABLE "ActivityTemplate" ADD COLUMN     "donneesLiees" "ActivityLienDonnees" NOT NULL DEFAULT 'AUCUNE';

-- AlterTable
ALTER TABLE "AdminRequest" ADD COLUMN     "activityInstanceId" TEXT;

-- CreateIndex
CREATE INDEX "AdminRequest_activityInstanceId_idx" ON "AdminRequest"("activityInstanceId");

-- AddForeignKey
ALTER TABLE "AdminRequest" ADD CONSTRAINT "AdminRequest_activityInstanceId_fkey" FOREIGN KEY ("activityInstanceId") REFERENCES "ActivityInstance"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Modèles de référence (annexe A) déjà importés : données liées évidentes.
UPDATE "ActivityTemplate" SET "donneesLiees" = 'DEMANDES_ACHAT'
  WHERE "preconfigure" AND "intitule" IN ('Analyse des besoins de réapprovisionnement', 'Suivi des commandes fournisseurs');
UPDATE "ActivityTemplate" SET "donneesLiees" = 'CRM_PIPELINE'
  WHERE "preconfigure" AND "intitule" IN ('Prospection et fidélisation', 'Suivi des partenariats et opportunités');
UPDATE "ActivityTemplate" SET "donneesLiees" = 'CRM_RECLAMATIONS'
  WHERE "preconfigure" AND "intitule" = 'Suivi des réclamations';
