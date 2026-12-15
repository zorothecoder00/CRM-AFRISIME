-- CreateEnum
CREATE TYPE "ActivityNature" AS ENUM ('RECURRENTE', 'PONCTUELLE');

-- AlterTable
ALTER TABLE "ActivityInstance" ADD COLUMN     "nature" "ActivityNature" NOT NULL DEFAULT 'RECURRENTE';

-- AlterTable
ALTER TABLE "ActivityTemplate" ADD COLUMN     "nature" "ActivityNature" NOT NULL DEFAULT 'RECURRENTE';
