-- CreateEnum
CREATE TYPE "ActivityTypeReponse" AS ENUM ('CASE', 'TEXTE', 'NOMBRE', 'DATE', 'CHOIX', 'OUI_NON', 'COMMENTAIRE');

-- CreateEnum
CREATE TYPE "ActivityDecisionType" AS ENUM ('VALIDEE', 'A_CORRIGER');

-- AlterTable
ALTER TABLE "ActivityInstance" ADD COLUMN     "motifNonRealisation" TEXT;

-- AlterTable
ALTER TABLE "ActivitySettings" ADD COLUMN     "delaiValidationHeures" INTEGER NOT NULL DEFAULT 24;

-- CreateTable
CREATE TABLE "ActivityChecklistStep" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "intitule" TEXT NOT NULL,
    "consigne" TEXT,
    "obligatoire" BOOLEAN NOT NULL DEFAULT true,
    "typeReponse" "ActivityTypeReponse" NOT NULL DEFAULT 'CASE',
    "choix" TEXT[],
    "pieceJointeRequise" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityChecklistStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityInstanceStep" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "intitule" TEXT NOT NULL,
    "consigne" TEXT,
    "obligatoire" BOOLEAN NOT NULL,
    "typeReponse" "ActivityTypeReponse" NOT NULL,
    "choix" TEXT[],
    "pieceJointeRequise" BOOLEAN NOT NULL,
    "fait" BOOLEAN NOT NULL DEFAULT false,
    "valeur" TEXT,
    "commentaire" TEXT,
    "renseigneParId" TEXT,
    "renseigneLe" TIMESTAMP(3),
    "commentaireSuperviseur" TEXT,

    CONSTRAINT "ActivityInstanceStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityAttachment" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "stepId" TEXT,
    "nom" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivitySubmission" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "soumisParId" TEXT NOT NULL,
    "soumisLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "commentaire" TEXT,
    "contenu" JSONB NOT NULL,
    "dansLesDelais" BOOLEAN NOT NULL,

    CONSTRAINT "ActivitySubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityDecision" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "decision" "ActivityDecisionType" NOT NULL,
    "commentaire" TEXT,
    "decideurId" TEXT NOT NULL,
    "decideLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActivityChecklistStep_templateId_ordre_idx" ON "ActivityChecklistStep"("templateId", "ordre");

-- CreateIndex
CREATE INDEX "ActivityInstanceStep_instanceId_ordre_idx" ON "ActivityInstanceStep"("instanceId", "ordre");

-- CreateIndex
CREATE INDEX "ActivityAttachment_instanceId_idx" ON "ActivityAttachment"("instanceId");

-- CreateIndex
CREATE INDEX "ActivityAttachment_stepId_idx" ON "ActivityAttachment"("stepId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivitySubmission_instanceId_version_key" ON "ActivitySubmission"("instanceId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityDecision_submissionId_key" ON "ActivityDecision"("submissionId");

-- AddForeignKey
ALTER TABLE "ActivityChecklistStep" ADD CONSTRAINT "ActivityChecklistStep_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ActivityTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstanceStep" ADD CONSTRAINT "ActivityInstanceStep_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "ActivityInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstanceStep" ADD CONSTRAINT "ActivityInstanceStep_renseigneParId_fkey" FOREIGN KEY ("renseigneParId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAttachment" ADD CONSTRAINT "ActivityAttachment_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "ActivityInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAttachment" ADD CONSTRAINT "ActivityAttachment_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "ActivityInstanceStep"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityAttachment" ADD CONSTRAINT "ActivityAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySubmission" ADD CONSTRAINT "ActivitySubmission_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "ActivityInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySubmission" ADD CONSTRAINT "ActivitySubmission_soumisParId_fkey" FOREIGN KEY ("soumisParId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDecision" ADD CONSTRAINT "ActivityDecision_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ActivitySubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDecision" ADD CONSTRAINT "ActivityDecision_decideurId_fkey" FOREIGN KEY ("decideurId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
