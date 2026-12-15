-- DropForeignKey
ALTER TABLE "ActivityInstance" DROP CONSTRAINT "ActivityInstance_responsableId_fkey";

-- DropForeignKey
ALTER TABLE "ActivitySchedule" DROP CONSTRAINT "ActivitySchedule_responsableId_fkey";

-- AlterTable
ALTER TABLE "ActivityInstance" ADD COLUMN     "equipeId" TEXT,
ALTER COLUMN "responsableId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ActivitySchedule" ADD COLUMN     "equipeId" TEXT,
ALTER COLUMN "responsableId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ActivityTemplate" ADD COLUMN     "equipeId" TEXT;

-- CreateIndex
CREATE INDEX "ActivityInstance_equipeId_idx" ON "ActivityInstance"("equipeId");

-- AddForeignKey
ALTER TABLE "ActivityTemplate" ADD CONSTRAINT "ActivityTemplate_equipeId_fkey" FOREIGN KEY ("equipeId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySchedule" ADD CONSTRAINT "ActivitySchedule_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySchedule" ADD CONSTRAINT "ActivitySchedule_equipeId_fkey" FOREIGN KEY ("equipeId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstance" ADD CONSTRAINT "ActivityInstance_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityInstance" ADD CONSTRAINT "ActivityInstance_equipeId_fkey" FOREIGN KEY ("equipeId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
