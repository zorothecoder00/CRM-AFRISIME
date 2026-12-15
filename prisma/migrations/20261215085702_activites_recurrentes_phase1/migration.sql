-- CreateEnum
CREATE TYPE "ActivityTemplateStatut" AS ENUM ('BROUILLON', 'ACTIF', 'SUSPENDU', 'ARCHIVE');

-- CreateEnum
CREATE TYPE "ActivityCategorie" AS ENUM ('FINANCE', 'CAISSE', 'COMMERCIAL', 'APPROVISIONNEMENT', 'STOCK', 'LOGISTIQUE', 'CREDIT', 'RH', 'ADMINISTRATION', 'MARKETING', 'DEVELOPPEMENT', 'RELATION_CLIENT', 'DIRECTION');

-- CreateEnum
CREATE TYPE "ActivityPriorite" AS ENUM ('BASSE', 'NORMALE', 'ELEVEE', 'URGENTE');

-- CreateEnum
CREATE TYPE "ActivityFrequence" AS ENUM ('QUOTIDIENNE', 'HEBDOMADAIRE', 'MENSUELLE', 'TRIMESTRIELLE', 'SEMESTRIELLE', 'ANNUELLE', 'PERSONNALISEE');

-- CreateEnum
CREATE TYPE "ActivityRegleMensuelle" AS ENUM ('JOUR_FIXE', 'DERNIER_JOUR', 'DERNIER_JOUR_OUVRE');

-- CreateEnum
CREATE TYPE "ActivityRegleJourNonOuvre" AS ENUM ('REPORTER', 'EXECUTER', 'IGNORER');

-- CreateEnum
CREATE TYPE "ActivityUniteIntervalle" AS ENUM ('JOURS', 'SEMAINES', 'MOIS');

-- CreateEnum
CREATE TYPE "ActivityInstanceStatut" AS ENUM ('PLANIFIEE', 'EN_COURS', 'SOUMISE', 'A_CORRIGER', 'VALIDEE', 'NON_REALISEE', 'ANNULEE');

-- CreateTable
CREATE TABLE "ActivityTemplate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "description" TEXT,
    "categorie" "ActivityCategorie" NOT NULL,
    "departmentId" TEXT,
    "prioriteDefaut" "ActivityPriorite" NOT NULL DEFAULT 'NORMALE',
    "responsableId" TEXT,
    "superviseurId" TEXT,
    "livrables" TEXT,
    "indicateurs" TEXT,
    "circuitValidation" TEXT,
    "statut" "ActivityTemplateStatut" NOT NULL DEFAULT 'BROUILLON',
    "preconfigure" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivitySchedule" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "frequence" "ActivityFrequence" NOT NULL,
    "joursSemaine" INTEGER[],
    "regleMensuelle" "ActivityRegleMensuelle" NOT NULL DEFAULT 'JOUR_FIXE',
    "jourDuMois" INTEGER,
    "moisReference" INTEGER,
    "intervalle" INTEGER,
    "uniteIntervalle" "ActivityUniteIntervalle",
    "dateDebut" TIMESTAMP(3) NOT NULL,
    "dateFin" TIMESTAMP(3),
    "heureDebut" TEXT NOT NULL,
    "heureEcheance" TEXT NOT NULL,
    "delaiEcheanceJours" INTEGER NOT NULL DEFAULT 0,
    "regleJourNonOuvre" "ActivityRegleJourNonOuvre" NOT NULL DEFAULT 'REPORTER',
    "priorite" "ActivityPriorite" NOT NULL DEFAULT 'NORMALE',
    "responsableId" TEXT NOT NULL,
    "superviseurId" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivitySchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityInstance" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT,
    "scheduleVersion" INTEGER NOT NULL DEFAULT 1,
    "templateId" TEXT NOT NULL,
    "datePrevue" TIMESTAMP(3) NOT NULL,
    "debutLe" TIMESTAMP(3) NOT NULL,
    "echeanceLe" TIMESTAMP(3) NOT NULL,
    "reportee" BOOLEAN NOT NULL DEFAULT false,
    "priorite" "ActivityPriorite" NOT NULL DEFAULT 'NORMALE',
    "statut" "ActivityInstanceStatut" NOT NULL DEFAULT 'PLANIFIEE',
    "responsableId" TEXT NOT NULL,
    "superviseurId" TEXT,
    "demarreLe" TIMESTAMP(3),
    "soumiseLe" TIMESTAMP(3),
    "clotureLe" TIMESTAMP(3),
    "motifAnnulation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityInstance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivitySettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "joursOuvres" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::INTEGER[],
    "heureDebutDefaut" TEXT NOT NULL DEFAULT '08:00',
    "heureEcheanceDefaut" TEXT NOT NULL DEFAULT '18:00',
    "horizonJours" INTEGER NOT NULL DEFAULT 30,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivitySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityEngineRun" (
    "id" TEXT NOT NULL,
    "declencheur" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "creees" INTEGER NOT NULL DEFAULT 0,
    "erreurs" JSONB,
    "userId" TEXT,

    CONSTRAINT "ActivityEngineRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ActivityTemplate_code_key" ON "ActivityTemplate"("code");

-- CreateIndex
CREATE INDEX "ActivityTemplate_departmentId_idx" ON "ActivityTemplate"("departmentId");

-- CreateIndex
CREATE INDEX "ActivityTemplate_statut_idx" ON "ActivityTemplate"("statut");

-- CreateIndex
CREATE INDEX "ActivityTemplate_categorie_idx" ON "ActivityTemplate"("categorie");

-- CreateIndex
CREATE INDEX "ActivitySchedule_templateId_idx" ON "ActivitySchedule"("templateId");

-- CreateIndex
CREATE INDEX "ActivitySchedule_responsableId_idx" ON "ActivitySchedule"("responsableId");

-- CreateIndex
CREATE INDEX "ActivitySchedule_actif_idx" ON "ActivitySchedule"("actif");

-- CreateIndex
CREATE INDEX "ActivityInstance_responsableId_debutLe_idx" ON "ActivityInstance"("responsableId", "debutLe");

-- CreateIndex
CREATE INDEX "ActivityInstance_templateId_idx" ON "ActivityInstance"("templateId");

-- CreateIndex
CREATE INDEX "ActivityInstance_statut_idx" ON "ActivityInstance"("statut");

-- CreateIndex
CREATE INDEX "ActivityInstance_debutLe_idx" ON "ActivityInstance"("debutLe");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityInstance_scheduleId_scheduleVersion_datePrevue_key" ON "ActivityInstance"("scheduleId", "scheduleVersion", "datePrevue");

-- CreateIndex
CREATE INDEX "ActivityEngineRun_startedAt_idx" ON "ActivityEngineRun"("startedAt");

-- AddForeignKey
ALTER TABLE "ActivityTemplate" ADD CONSTRAINT "ActivityTemplate_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTemplate" ADD CONSTRAINT "ActivityTemplate_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTemplate" ADD CONSTRAINT "ActivityTemplate_superviseurId_fkey" FOREIGN KEY ("superviseurId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityTemplate" ADD CONSTRAINT "ActivityTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySchedule" ADD CONSTRAINT "ActivitySchedule_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ActivityTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySchedule" ADD CONSTRAINT "ActivitySchedule_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySchedule" ADD CONSTRAINT "ActivitySchedule_superviseurId_fkey" FOREIGN KEY ("superviseurId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySchedule" ADD CONSTRAINT "ActivitySchedule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstance" ADD CONSTRAINT "ActivityInstance_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "ActivitySchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstance" ADD CONSTRAINT "ActivityInstance_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ActivityTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstance" ADD CONSTRAINT "ActivityInstance_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstance" ADD CONSTRAINT "ActivityInstance_superviseurId_fkey" FOREIGN KEY ("superviseurId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
