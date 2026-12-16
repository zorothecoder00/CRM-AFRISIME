// Ordre par defaut (retour utilisateur — agencement des blocs) : les deux
// premieres lignes rapprochent des cartes de taille comparable
// (Taches en retard/Performance par departement, Taux d'avancement/Respect
// des delais) ; Temps passe + Productivite par equipe (plus courtes que
// Charge de travail) sont empilees dans la meme cellule pour equilibrer la
// ligne — voir la logique de regroupement dans tableaux-de-bord/page.tsx.
export const WIDGET_DEFS = [
  { key: "OVERDUE_TASKS", label: "Tâches en retard" },
  { key: "DEPARTMENT_PERFORMANCE", label: "Performance par département" },
  { key: "WORKLOAD", label: "Charge de travail" },
  { key: "TIME_SPENT", label: "Temps passé" },
  { key: "TEAM_PRODUCTIVITY", label: "Productivité par équipe" },
  { key: "PROJECT_PROGRESS", label: "Taux d'avancement des projets" },
  { key: "DEADLINE_COMPLIANCE", label: "Respect des délais" },
  { key: "HR_INDICATORS", label: "Indicateurs RH" },
  { key: "ACTIVITIES", label: "Activités récurrentes" },
] as const;

// Widgets ajoutés après coup, avec leur date d'ajout : une préférence
// enregistrée avant cette date ne les connaissait pas, ils y sont ajoutés en
// fin de liste (une préférence enregistrée depuis respecte le choix fait).
const WIDGET_ADDED_ON: Partial<Record<(typeof WIDGET_DEFS)[number]["key"], string>> = {
  ACTIVITIES: "2026-12-16T00:00:00Z",
};

export type WidgetKey = (typeof WIDGET_DEFS)[number]["key"];

export const DEFAULT_WIDGET_ORDER: WidgetKey[] = WIDGET_DEFS.map((w) => w.key);

export function widgetLabel(key: string): string {
  return WIDGET_DEFS.find((w) => w.key === key)?.label ?? key;
}

/**
 * Valide et filtre une liste de clés stockées (ignore les clés inconnues/obsolètes).
 * `savedAt` : date d'enregistrement de la préférence, pour y ajouter les
 * widgets apparus depuis.
 */
export function sanitizeWidgetOrder(input: unknown, savedAt?: Date): WidgetKey[] {
  if (!Array.isArray(input)) return DEFAULT_WIDGET_ORDER;
  const validKeys = new Set(DEFAULT_WIDGET_ORDER);
  const filtered = input.filter((k): k is WidgetKey => validKeys.has(k));
  if (filtered.length === 0) return DEFAULT_WIDGET_ORDER;
  const added = savedAt
    ? DEFAULT_WIDGET_ORDER.filter((k) => {
        const on = WIDGET_ADDED_ON[k];
        return on !== undefined && !filtered.includes(k) && savedAt < new Date(on);
      })
    : [];
  return [...filtered, ...added];
}
