-- Activités récurrentes : catégories configurables et formats de pièce par étape.
-- Écrite à la main : la colonne "categorie" est convertie (enum -> texte) sans
-- perte, au lieu d'être supprimée puis recréée comme le proposait Prisma.

-- Catégories : table de référence, préremplie avec les 13 catégories d'origine.
CREATE TABLE "ActivityCategory" (
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityCategory_pkey" PRIMARY KEY ("code")
);

CREATE UNIQUE INDEX "ActivityCategory_libelle_key" ON "ActivityCategory"("libelle");
CREATE INDEX "ActivityCategory_actif_ordre_idx" ON "ActivityCategory"("actif", "ordre");

INSERT INTO "ActivityCategory" ("code", "libelle", "ordre", "updatedAt") VALUES
    ('FINANCE', 'Finance', 1, CURRENT_TIMESTAMP),
    ('CAISSE', 'Caisse', 2, CURRENT_TIMESTAMP),
    ('COMMERCIAL', 'Commercial', 3, CURRENT_TIMESTAMP),
    ('APPROVISIONNEMENT', 'Approvisionnement', 4, CURRENT_TIMESTAMP),
    ('STOCK', 'Stock', 5, CURRENT_TIMESTAMP),
    ('LOGISTIQUE', 'Logistique', 6, CURRENT_TIMESTAMP),
    ('CREDIT', 'Crédit / recouvrement', 7, CURRENT_TIMESTAMP),
    ('RH', 'Ressources humaines', 8, CURRENT_TIMESTAMP),
    ('ADMINISTRATION', 'Administration', 9, CURRENT_TIMESTAMP),
    ('MARKETING', 'Marketing', 10, CURRENT_TIMESTAMP),
    ('DEVELOPPEMENT', 'Développement', 11, CURRENT_TIMESTAMP),
    ('RELATION_CLIENT', 'Relation clientèle', 12, CURRENT_TIMESTAMP),
    ('DIRECTION', 'Direction', 13, CURRENT_TIMESTAMP);

-- Conversion de la colonne : les valeurs existantes deviennent des codes.
ALTER TABLE "ActivityTemplate" ALTER COLUMN "categorie" TYPE TEXT USING "categorie"::TEXT;
DROP TYPE "ActivityCategorie";

ALTER TABLE "ActivityTemplate" ADD CONSTRAINT "ActivityTemplate_categorie_fkey" FOREIGN KEY ("categorie") REFERENCES "ActivityCategory"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Formats acceptés pour la pièce d'une étape (vide = tous les formats du module).
ALTER TABLE "ActivityChecklistStep" ADD COLUMN "formatsAutorises" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ActivityInstanceStep" ADD COLUMN "formatsAutorises" TEXT[] DEFAULT ARRAY[]::TEXT[];
