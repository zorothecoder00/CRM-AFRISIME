import { prisma } from "@/lib/prisma";

// Catégories de la bibliothèque, gérées dans Paramètres (cahier des charges
// activités récurrentes §4, menu 8). Le code, enregistré sur les modèles, ne
// change jamais ; seul le libellé se renomme. Une catégorie inactive n'est plus
// proposée à la saisie mais reste affichée sur les modèles qui l'utilisent.

export type ActivityCategoryRow = { code: string; libelle: string; actif: boolean };

export async function getActivityCategories(): Promise<ActivityCategoryRow[]> {
  return prisma.activityCategory.findMany({
    orderBy: [{ ordre: "asc" }, { libelle: "asc" }],
    select: { code: true, libelle: true, actif: true },
  });
}

/** Libellé par code, toutes catégories confondues (actives ou non). */
export function categoryLabelMap(categories: ActivityCategoryRow[]): Record<string, string> {
  return Object.fromEntries(categories.map((c) => [c.code, c.libelle]));
}

/**
 * Options d'un formulaire : les catégories actives, plus la catégorie
 * actuelle du modèle si elle a été désactivée depuis (pour ne pas la perdre).
 */
export function categoryOptions(categories: ActivityCategoryRow[], current?: string | null) {
  return categories
    .filter((c) => c.actif || c.code === current)
    .map((c) => ({ id: c.code, label: c.actif ? c.libelle : `${c.libelle} (désactivée)` }));
}

/** Code stable dérivé du libellé : « Qualité & hygiène » → QUALITE_HYGIENE. */
export function categoryCodeFromLabel(libelle: string, taken: Set<string>): string {
  const base =
    libelle
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "CATEGORIE";
  let code = base;
  for (let i = 2; taken.has(code); i++) code = `${base}_${i}`;
  return code;
}

/**
 * Vérifie qu'une catégorie peut être choisie : elle doit exister et être
 * active, sauf si c'est déjà celle du modèle modifié.
 */
export async function assertCategoryUsable(code: string, current?: string | null): Promise<void> {
  const category = await prisma.activityCategory.findUnique({ where: { code }, select: { actif: true } });
  if (!category) throw new Error("Catégorie inconnue.");
  if (!category.actif && code !== current) throw new Error("Cette catégorie est désactivée : choisissez-en une autre.");
}
