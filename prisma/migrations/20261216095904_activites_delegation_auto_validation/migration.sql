-- Activités récurrentes : délégation d'auto-validation (ajout pur, sans effet sur l'existant).
-- AlterTable
ALTER TABLE "ActivityDecision" ADD COLUMN     "delegationId" TEXT;

-- CreateTable
CREATE TABLE "ActivityDelegation" (
    "id" TEXT NOT NULL,
    "beneficiaireId" TEXT NOT NULL,
    "templateId" TEXT,
    "departmentId" TEXT,
    "debut" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3) NOT NULL,
    "motif" TEXT NOT NULL,
    "accordeeParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoqueeLe" TIMESTAMP(3),
    "revoqueeParId" TEXT,
    "motifRevocation" TEXT,

    CONSTRAINT "ActivityDelegation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActivityDelegation_beneficiaireId_fin_idx" ON "ActivityDelegation"("beneficiaireId", "fin");

-- CreateIndex
CREATE INDEX "ActivityDelegation_templateId_idx" ON "ActivityDelegation"("templateId");

-- CreateIndex
CREATE INDEX "ActivityDelegation_departmentId_idx" ON "ActivityDelegation"("departmentId");

-- AddForeignKey
ALTER TABLE "ActivityDecision" ADD CONSTRAINT "ActivityDecision_delegationId_fkey" FOREIGN KEY ("delegationId") REFERENCES "ActivityDelegation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDelegation" ADD CONSTRAINT "ActivityDelegation_beneficiaireId_fkey" FOREIGN KEY ("beneficiaireId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDelegation" ADD CONSTRAINT "ActivityDelegation_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ActivityTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDelegation" ADD CONSTRAINT "ActivityDelegation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDelegation" ADD CONSTRAINT "ActivityDelegation_accordeeParId_fkey" FOREIGN KEY ("accordeeParId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDelegation" ADD CONSTRAINT "ActivityDelegation_revoqueeParId_fkey" FOREIGN KEY ("revoqueeParId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

