-- Activités récurrentes : validation à plusieurs niveaux.
-- Les modèles et occurrences existants gardent un seul niveau (superviseur).
-- DropIndex
DROP INDEX "ActivityDecision_submissionId_key";

-- AlterTable
ALTER TABLE "ActivityDecision" ADD COLUMN     "niveau" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ActivityInstance" ADD COLUMN     "niveauDepuis" TIMESTAMP(3),
ADD COLUMN     "niveauEnCours" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "niveauxValidation" JSONB NOT NULL DEFAULT '[{"type":"SUPERVISEUR"}]',
ADD COLUMN     "validateurAttenduId" TEXT;

-- AlterTable
ALTER TABLE "ActivityTemplate" ADD COLUMN     "niveauxValidation" JSONB NOT NULL DEFAULT '[{"type":"SUPERVISEUR"}]';

-- CreateIndex
CREATE UNIQUE INDEX "ActivityDecision_submissionId_niveau_key" ON "ActivityDecision"("submissionId", "niveau");

-- CreateIndex
CREATE INDEX "ActivityInstance_validateurAttenduId_idx" ON "ActivityInstance"("validateurAttenduId");


-- Soumissions déjà en attente : le délai du niveau 1 court depuis la soumission.
UPDATE "ActivityInstance" SET "niveauDepuis" = "soumiseLe" WHERE "statut" = 'SOUMISE' AND "niveauDepuis" IS NULL;
