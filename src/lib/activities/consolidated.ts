import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { afrigesChiffreLabel } from "@/lib/activities/afriges-catalog";
import { listAfrigesPointsDeVente } from "@/lib/activities/afriges";
import { buildInstanceWhere, type ActivityFilters, type ResolvedPeriod } from "@/lib/activities/reporting";
import type { ActivityUser } from "@/lib/activities/access";

// Tableau de bord consolidé (cahier des charges §10, « Rapport de gestion » :
// consolider les indicateurs VALIDÉS des différents modules). Une série =
// une étape « Nombre » reprenant un chiffre AfriGes (cleAfriges) dans un
// modèle d'activité ; ses points = les occurrences VALIDÉES, donc des valeurs
// contrôlées par un superviseur, jamais les chiffres bruts d'AfriGes.
// Une occurrence échue et non validée après le dernier point rend la série
// « périmée » : la valeur affichée est ancienne.

/** Domaine affiché, d'après la source liée au modèle (la banque est isolée de la comptabilité). */
const DOMAINES: Record<string, string> = {
  AFRIGES_CAISSE: "Caisse",
  AFRIGES_VENTES: "Ventes",
  AFRIGES_STOCK: "Stock",
  AFRIGES_CREDIT: "Crédit et recouvrement",
  AFRIGES_LIVRAISONS: "Livraisons",
  AFRIGES_REAPPRO: "Réapprovisionnement",
  AFRIGES_COMPTA: "Comptabilité",
  AFRIGES_RECLAMATIONS: "Réclamations",
};
const CLES_BANQUE = new Set([
  "releve_non_rapproche",
  "releve_non_rapproche_montant",
  "ecritures_banque_non_rapprochees",
  "rapprochements_en_cours",
  "ecart_dernier_rapprochement",
  "solde_banque_comptable",
]);
export const ORDRE_DOMAINES = ["Caisse", "Ventes", "Stock", "Crédit et recouvrement", "Livraisons", "Réapprovisionnement", "Comptabilité", "Banque", "Réclamations", "Autres"];

export function domaineOf(donneesLiees: string, cle: string): string {
  if (donneesLiees === "AFRIGES_COMPTA" && CLES_BANQUE.has(cle)) return "Banque";
  return DOMAINES[donneesLiees] ?? "Autres";
}

/** Nombre d'occurrences validées gardées par série pour l'évolution. */
export const EVOLUTION_POINTS = 6;

export type ValidatedPoint = {
  templateId: string;
  templateCode: string;
  templateIntitule: string;
  donneesLiees: string;
  instanceId: string;
  echeanceLe: Date;
  valideLe: Date | null;
  valideur: string | null;
  cle: string;
  intitule: string;
  valeur: number | null;
  valeurAfriges: number | null;
  objectifOperateur: string | null;
  objectifValeur: number | null;
  objectifValeur2: number | null;
  unite: string | null;
  objectifAtteint: boolean | null;
};

export type OverdueInstance = { templateId: string; instanceId: string; echeanceLe: Date };

export type ConsolidatedSeries = {
  key: string;
  domaine: string;
  label: string;
  templateId: string;
  templateCode: string;
  templateIntitule: string;
  last: ValidatedPoint;
  /** Valeurs des dernières occurrences validées, de la plus ancienne à la plus récente. */
  evolution: number[];
  /** Objectif manqué sur combien des dernières occurrences validées (parmi celles évaluées). */
  manques: number;
  evalues: number;
  /** Échec sur toutes les dernières évaluations d'affilée, en partant de la plus récente. */
  manquesDeSuite: number;
  /** Occurrence échue, non validée, plus récente que le dernier point. */
  perimee: OverdueInstance | null;
};

/**
 * Regroupe les points validés en séries et marque les séries périmées. Ne
 * garde que les séries ayant un point dans la période, ou périmées par une
 * occurrence de la période (la dernière valeur connue est alors ancienne).
 */
export function buildConsolidated(points: ValidatedPoint[], overdue: OverdueInstance[], periodStart: Date): ConsolidatedSeries[] {
  const groups = new Map<string, ValidatedPoint[]>();
  for (const p of points) {
    if (p.valeur === null) continue;
    const key = `${p.templateId}:${p.cle}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const series: ConsolidatedSeries[] = [];
  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => a.echeanceLe.getTime() - b.echeanceLe.getTime());
    const last = sorted[sorted.length - 1];
    const recent = sorted.slice(-EVOLUTION_POINTS);
    const evaluated = recent.filter((p) => p.objectifAtteint !== null);
    let manquesDeSuite = 0;
    for (const p of [...evaluated].reverse()) {
      if (p.objectifAtteint) break;
      manquesDeSuite += 1;
    }
    const perimee =
      overdue
        .filter((o) => o.templateId === last.templateId && o.echeanceLe > last.echeanceLe)
        .sort((a, b) => b.echeanceLe.getTime() - a.echeanceLe.getTime())[0] ?? null;
    const inPeriod = last.echeanceLe >= periodStart || (perimee !== null && perimee.echeanceLe >= periodStart);
    if (!inPeriod) continue;
    series.push({
      key,
      domaine: domaineOf(last.donneesLiees, last.cle),
      label: afrigesChiffreLabel(last.donneesLiees, last.cle) ?? last.intitule,
      templateId: last.templateId,
      templateCode: last.templateCode,
      templateIntitule: last.templateIntitule,
      last,
      evolution: recent.map((p) => p.valeur as number),
      manques: evaluated.filter((p) => p.objectifAtteint === false).length,
      evalues: evaluated.length,
      manquesDeSuite,
      perimee,
    });
  }
  const rank = (d: string) => {
    const i = ORDRE_DOMAINES.indexOf(d);
    return i === -1 ? ORDRE_DOMAINES.length : i;
  };
  return series.sort((a, b) => rank(a.domaine) - rank(b.domaine) || a.templateCode.localeCompare(b.templateCode) || a.label.localeCompare(b.label));
}

export function summarize(series: ConsolidatedSeries[]) {
  const withObjective = series.filter((s) => s.last.objectifAtteint !== null);
  const atteints = withObjective.filter((s) => s.last.objectifAtteint).length;
  return {
    suivis: series.length,
    domaines: new Set(series.map((s) => s.domaine)).size,
    activites: new Set(series.map((s) => s.templateId)).size,
    avecObjectif: withObjective.length,
    atteints,
    taux: withObjective.length ? atteints / withObjective.length : null,
    horsObjectif: withObjective.length - atteints,
    perimees: series.filter((s) => s.perimee).length,
  };
}

function toNumber(v: string | null): number | null {
  if (v === null || v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Recul pour l'évolution et la dernière valeur connue d'une série périmée. */
const RECUL_JOURS = 400;

export async function loadConsolidated(filters: ActivityFilters, user: ActivityUser, period: ResolvedPeriod, now: Date) {
  const debutRecul = new Date(period.debut.getTime() - RECUL_JOURS * 86_400_000);
  const scope = buildInstanceWhere(filters, user, { debut: debutRecul, fin: period.fin }, now);
  const where: Prisma.ActivityInstanceWhereInput = {
    AND: [scope, { statut: "VALIDEE" }, { steps: { some: { cleAfriges: { not: null } } } }],
  };
  const instances = await prisma.activityInstance.findMany({
    where,
    select: {
      id: true,
      templateId: true,
      echeanceLe: true,
      clotureLe: true,
      template: { select: { code: true, intitule: true, donneesLiees: true } },
      steps: {
        where: { cleAfriges: { not: null } },
        select: {
          cleAfriges: true,
          intitule: true,
          valeur: true,
          valeurAfriges: true,
          objectifOperateur: true,
          objectifValeur: true,
          objectifValeur2: true,
          objectifUnite: true,
          objectifAtteint: true,
        },
      },
      submissions: {
        orderBy: { version: "desc" },
        take: 1,
        select: { decisions: { where: { decision: "VALIDEE" }, orderBy: { niveau: "desc" }, take: 1, select: { decideLe: true, decideur: { select: { name: true } } } } },
      },
    },
    orderBy: { echeanceLe: "asc" },
    take: 5000,
  });
  const points: ValidatedPoint[] = instances.flatMap((i) => {
    const decision = i.submissions[0]?.decisions[0];
    return i.steps.map((s) => ({
      templateId: i.templateId,
      templateCode: i.template.code,
      templateIntitule: i.template.intitule,
      donneesLiees: i.template.donneesLiees,
      instanceId: i.id,
      echeanceLe: i.echeanceLe,
      valideLe: decision?.decideLe ?? i.clotureLe,
      valideur: decision?.decideur.name ?? null,
      cle: s.cleAfriges as string,
      intitule: s.intitule,
      valeur: toNumber(s.valeur),
      valeurAfriges: s.valeurAfriges,
      objectifOperateur: s.objectifOperateur,
      objectifValeur: s.objectifValeur,
      objectifValeur2: s.objectifValeur2,
      unite: s.objectifUnite,
      objectifAtteint: s.objectifAtteint,
    }));
  });
  const templateIds = [...new Set(points.map((p) => p.templateId))];
  // Occurrences échues non validées (non démarrées comprises : elles n'ont pas encore d'étapes).
  const overdue = templateIds.length
    ? await prisma.activityInstance.findMany({
        where: { AND: [scope, { templateId: { in: templateIds } }, { echeanceLe: { lt: now } }, { statut: { notIn: ["VALIDEE", "ANNULEE"] } }] },
        select: { templateId: true, id: true, echeanceLe: true },
      })
    : [];
  return buildConsolidated(
    points,
    overdue.map((o) => ({ templateId: o.templateId, instanceId: o.id, echeanceLe: o.echeanceLe })),
    period.debut
  );
}

/**
 * Points de vente des modèles liés à AfriGes (filtre de la page) : codes
 * présents sur les modèles, nommés d'après AfriGes, le code seul à défaut.
 */
export async function loadPointDeVenteOptions(): Promise<{ id: string; label: string }[]> {
  const codes = (
    await prisma.activityTemplate.findMany({
      where: { afrigesPointDeVente: { not: null } },
      distinct: ["afrigesPointDeVente"],
      select: { afrigesPointDeVente: true },
    })
  )
    .map((t) => t.afrigesPointDeVente as string)
    .sort();
  if (codes.length === 0) return [];
  const noms = new Map((await listAfrigesPointsDeVente())?.map((p) => [p.code, p.nom]) ?? []);
  return codes.map((code) => ({ id: code, label: noms.has(code) ? `${noms.get(code)} (${code})` : code }));
}

const OPERATEURS: Record<string, string> = { EGAL: "=", AU_MOINS: "≥", AU_PLUS: "≤" };

export function formatValeur(v: number, unite: string | null): string {
  const s = v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return unite ? `${s} ${unite}` : s;
}

export function formatObjectif(p: Pick<ValidatedPoint, "objectifOperateur" | "objectifValeur" | "objectifValeur2" | "unite">): string | null {
  if (!p.objectifOperateur || p.objectifValeur === null) return null;
  if (p.objectifOperateur === "ENTRE" && p.objectifValeur2 !== null) {
    return `entre ${formatValeur(p.objectifValeur, null)} et ${formatValeur(p.objectifValeur2, p.unite)}`;
  }
  return `${OPERATEURS[p.objectifOperateur] ?? p.objectifOperateur} ${formatValeur(p.objectifValeur, p.unite)}`;
}
