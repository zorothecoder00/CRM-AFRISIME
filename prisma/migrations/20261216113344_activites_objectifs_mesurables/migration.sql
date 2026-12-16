-- Activités récurrentes : objectifs mesurables par étape de checklist (ajout pur).
-- CreateEnum
CREATE TYPE "ActivityObjectifOperateur" AS ENUM ('EGAL', 'AU_MOINS', 'AU_PLUS', 'ENTRE');

-- AlterTable
ALTER TABLE "ActivityChecklistStep" ADD COLUMN     "objectifOperateur" "ActivityObjectifOperateur",
ADD COLUMN     "objectifReponse" TEXT,
ADD COLUMN     "objectifUnite" TEXT,
ADD COLUMN     "objectifValeur" DOUBLE PRECISION,
ADD COLUMN     "objectifValeur2" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "ActivityInstanceStep" ADD COLUMN     "objectifAtteint" BOOLEAN,
ADD COLUMN     "objectifOperateur" "ActivityObjectifOperateur",
ADD COLUMN     "objectifReponse" TEXT,
ADD COLUMN     "objectifUnite" TEXT,
ADD COLUMN     "objectifValeur" DOUBLE PRECISION,
ADD COLUMN     "objectifValeur2" DOUBLE PRECISION;

