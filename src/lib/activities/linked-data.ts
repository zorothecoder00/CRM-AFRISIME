import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { formatMontant, getOrganizationDevise } from "@/lib/currency";
import { formatLomeDate } from "@/lib/activities/time";
import {
  ageInDays,
  averageFollowUpDays,
  CLOTURE_PROCHE_JOURS,
  complaintFollowUps,
  DAY_MS,
  needsRelaunch,
  RELANCE_JOURS,
  SITE_COMPLAINT_PREFIX,
} from "@/lib/activities/linked-data-rules";
import { isAfrigesLien, loadAfrigesData } from "@/lib/activities/afriges";

// « Données liées » d'une activité (cahier des charges §10 : le module
// récupère les données existantes des autres modules et déclenche des
// contrôles, sans ressaisie). Lecture seule : rien n'est modifié ici.
// - CRM_PIPELINE : opportunités (Suivi des partenariats, Prospection) ;
// - CRM_RECLAMATIONS : réclamations reçues du site et suites données ;
// - DEMANDES_ACHAT : demandes d'achat du département (Réapprovisionnement) ;
// - AFRIGES_* : caisse, ventes, stock, crédit, livraisons, réappro, comptabilité, réclamations lus dans AfriGes (src/lib/activities/afriges.ts).

export type LienDonnees =
  | "AUCUNE"
  | "CRM_PIPELINE"
  | "CRM_RECLAMATIONS"
  | "DEMANDES_ACHAT"
  | "AFRIGES_CAISSE"
  | "AFRIGES_VENTES"
  | "AFRIGES_STOCK"
  | "AFRIGES_CREDIT"
  | "AFRIGES_LIVRAISONS"
  | "AFRIGES_REAPPRO"
  | "AFRIGES_COMPTA"
  | "AFRIGES_RECLAMATIONS";

export const LIEN_DONNEES_LABELS: Record<LienDonnees, string> = {
  AUCUNE: "Aucune",
  CRM_PIPELINE: "Pipeline CRM (opportunités)",
  CRM_RECLAMATIONS: "Réclamations du site AfriSime (CRM)",
  DEMANDES_ACHAT: "Demandes d'achat du département",
  AFRIGES_CAISSE: "AfriGes — caisse (clôtures, encaissements, écarts)",
  AFRIGES_VENTES: "AfriGes — ventes",
  AFRIGES_STOCK: "AfriGes — stock (inventaires, ruptures, écarts)",
  AFRIGES_CREDIT: "AfriGes — crédit et recouvrement",
  AFRIGES_LIVRAISONS: "AfriGes — livraisons (commandes, tournées, anomalies)",
  AFRIGES_REAPPRO: "AfriGes — réapprovisionnement (proposition de demande d'achat)",
  AFRIGES_COMPTA: "AfriGes — comptabilité (écritures à valider, contrôles, compte d'attente, TVA)",
  AFRIGES_RECLAMATIONS: "AfriGes — réclamations clients (dossiers ouverts, prise en charge, délais, litiges)",
};

/** Droit nécessaire pour voir le détail des données liées (null : l'accès à l'occurrence suffit). */
export const LIEN_DONNEES_PERMISSION: Record<Exclude<LienDonnees, "AUCUNE">, string | null> = {
  CRM_PIPELINE: PERMISSIONS.CRM_READ,
  CRM_RECLAMATIONS: PERMISSIONS.CRM_READ,
  DEMANDES_ACHAT: PERMISSIONS.ADMIN_REQUEST_READ,
  // Chiffres de l'activité elle-même (le caissier voit sa caisse) : l'accès à
  // l'occurrence suffit, la page le vérifie déjà.
  AFRIGES_CAISSE: null,
  AFRIGES_VENTES: null,
  AFRIGES_STOCK: null,
  AFRIGES_CREDIT: null,
  AFRIGES_LIVRAISONS: null,
  AFRIGES_REAPPRO: null,
  AFRIGES_COMPTA: null,
  AFRIGES_RECLAMATIONS: null,
};

export type LinkedIndicator = { label: string; value: string; warn?: boolean };
export type LinkedItem = { label: string; detail?: string; href?: string; warn?: boolean };
/**
 * `total` : nombre réel d'éléments quand la source a tronqué la liste.
 * `keep` : liste gardée dans la soumission (pièce de contrôle, ex. journal des clôtures AfriGes).
 */
export type LinkedList = { title: string; empty: string; items: LinkedItem[]; total?: number; keep?: boolean };
export type LinkedData = {
  type: Exclude<LienDonnees, "AUCUNE">;
  titre: string;
  /** Lien vers le module source ; absent si l'application externe n'a pas d'adresse connue. */
  moduleHref?: string;
  /** Données d'une autre application (AfriGes) : lien ouvert dans un nouvel onglet. */
  external?: boolean;
  du: Date;
  au: Date;
  indicators: LinkedIndicator[];
  lists: LinkedList[];
  note?: string;
  /** Source injoignable : la fiche reste utilisable, le motif est affiché. */
  erreur?: string;
  /** Valeurs brutes par clé (AfriGes), pour pré-remplir les étapes « Nombre ». */
  valeurs?: Record<string, number>;
  /** Réapprovisionnement : demande d'achat AfriGes déjà créée depuis l'occurrence. */
  demandeAchat?: { reference: string; statut: string } | null;
};

/** Ce qui est gardé dans la soumission : les indicateurs au moment de soumettre. */
export type LinkedDataSnapshot = {
  titre: string;
  du: string;
  au: string;
  indicateurs: { label: string; value: string }[];
  /** Listes marquées `keep`, telles qu'au moment de soumettre. */
  listes?: { titre: string; total?: number; elements: { label: string; detail?: string; warn?: boolean }[] }[];
  erreur?: string;
};

export type LinkedContext = {
  instanceId: string;
  templateId: string;
  departmentId: string | null;
  responsableId: string | null;
  echeanceLe: Date;
  /** Code du point de vente AfriGes du modèle (liaisons AFRIGES_*), null = toute l'entreprise. */
  afrigesPointDeVente?: string | null;
};

const LIST_MAX = 8;

/**
 * Période couverte : depuis l'échéance de l'occurrence précédente de la même
 * activité (30 jours à défaut), jusqu'à maintenant.
 */
async function periodFor(ctx: LinkedContext, now: Date): Promise<{ du: Date; au: Date }> {
  const previous = await prisma.activityInstance.findFirst({
    where: { templateId: ctx.templateId, id: { not: ctx.instanceId }, statut: { not: "ANNULEE" }, echeanceLe: { lt: ctx.echeanceLe } },
    orderBy: { echeanceLe: "desc" },
    select: { echeanceLe: true },
  });
  return { du: previous?.echeanceLe ?? new Date(ctx.echeanceLe.getTime() - 30 * DAY_MS), au: now };
}

const OPEN_OPPORTUNITY = { notIn: ["GAGNEE", "PERDUE"] as ("GAGNEE" | "PERDUE")[] };
const STAGES = [
  ["NOUVEAU", "Nouveau"],
  ["QUALIFICATION", "Qualification"],
  ["PROPOSITION", "Proposition"],
  ["NEGOCIATION", "Négociation"],
] as const;

async function crmPipeline(ctx: LinkedContext, du: Date, au: Date, now: Date): Promise<LinkedData> {
  const devise = await getOrganizationDevise();
  const [open, created, won, lost] = await Promise.all([
    prisma.crmOpportunity.findMany({
      where: { statut: OPEN_OPPORTUNITY },
      select: {
        id: true,
        nom: true,
        statut: true,
        montantEstime: true,
        probabilite: true,
        dateClotureEstimee: true,
        ownerId: true,
        createdAt: true,
        organization: { select: { nom: true } },
        interactions: { orderBy: { dateInteraction: "desc" }, take: 1, select: { dateInteraction: true } },
      },
      take: 500,
    }),
    prisma.crmOpportunity.count({ where: { createdAt: { gte: du, lte: au } } }),
    // Le CRM ne date pas le passage en « gagnée » : dernière modification sur la période.
    prisma.crmOpportunity.count({ where: { statut: "GAGNEE", updatedAt: { gte: du, lte: au } } }),
    prisma.crmOpportunity.count({ where: { statut: "PERDUE", updatedAt: { gte: du, lte: au } } }),
  ]);
  const amount = (o: (typeof open)[number]) => (o.montantEstime ? Number(o.montantEstime) : 0);
  const total = open.reduce((s, o) => s + amount(o), 0);
  const weighted = open.reduce((s, o) => s + (amount(o) * (o.probabilite ?? 0)) / 100, 0);
  const lastActivity = (o: (typeof open)[number]) => o.interactions[0]?.dateInteraction ?? o.createdAt;
  const relaunch = open.filter((o) => needsRelaunch(lastActivity(o), now)).sort((a, b) => lastActivity(a).getTime() - lastActivity(b).getTime());
  const horizon = new Date(now.getTime() + CLOTURE_PROCHE_JOURS * DAY_MS);
  const closing = open
    .filter((o) => o.dateClotureEstimee && o.dateClotureEstimee <= horizon)
    .sort((a, b) => a.dateClotureEstimee!.getTime() - b.dateClotureEstimee!.getTime());
  const mine = ctx.responsableId ? open.filter((o) => o.ownerId === ctx.responsableId).length : 0;
  const item = (o: (typeof open)[number], detail: string, warn = false): LinkedItem => ({
    label: `${o.nom}${o.organization ? ` — ${o.organization.nom}` : ""}`,
    detail,
    href: `/crm/opportunites/${o.id}`,
    warn,
  });

  return {
    type: "CRM_PIPELINE",
    titre: "Pipeline CRM",
    moduleHref: "/crm/pipeline",
    du,
    au,
    indicators: [
      { label: "Opportunités ouvertes", value: `${open.length}${ctx.responsableId ? ` (dont ${mine} à vous)` : ""}` },
      { label: "Montant estimé", value: formatMontant(Math.round(total), devise) },
      { label: "Montant pondéré", value: formatMontant(Math.round(weighted), devise) },
      ...STAGES.map(([k, label]) => ({ label, value: String(open.filter((o) => o.statut === k).length) })),
      { label: "Nouvelles sur la période", value: String(created) },
      { label: "Gagnées / perdues", value: `${won} / ${lost}` },
      { label: `À relancer (${RELANCE_JOURS} j sans échange)`, value: String(relaunch.length), warn: relaunch.length > 0 },
    ],
    lists: [
      {
        title: "À relancer",
        empty: "Aucune opportunité sans échange récent.",
        items: relaunch.slice(0, LIST_MAX).map((o) => item(o, `dernier échange il y a ${ageInDays(lastActivity(o), now)} j`, true)),
      },
      {
        title: `Clôtures prévues (${CLOTURE_PROCHE_JOURS} prochains jours ou dépassées)`,
        empty: "Aucune clôture prévue prochainement.",
        items: closing
          .slice(0, LIST_MAX)
          .map((o) => item(o, `clôture ${o.dateClotureEstimee! < now ? "dépassée, prévue le" : "prévue le"} ${formatLomeDate(o.dateClotureEstimee!)}`, o.dateClotureEstimee! < now)),
      },
    ],
  };
}

async function crmComplaints(du: Date, au: Date, now: Date): Promise<LinkedData> {
  // Réclamations des 12 derniers mois (les plus anciennes sans suite restent visibles).
  const since = new Date(now.getTime() - 365 * DAY_MS);
  const complaints = await prisma.crmInteraction.findMany({
    where: { contenu: { startsWith: SITE_COMPLAINT_PREFIX }, dateInteraction: { gte: since } },
    select: {
      id: true,
      dateInteraction: true,
      contactId: true,
      organizationId: true,
      contact: { select: { prenom: true, nom: true } },
      organization: { select: { nom: true } },
    },
    orderBy: { dateInteraction: "desc" },
    take: 500,
  });
  const partyKey = (r: { contactId: string | null; organizationId: string | null }) =>
    r.contactId ? `contact:${r.contactId}` : r.organizationId ? `org:${r.organizationId}` : null;
  const contactIds = [...new Set(complaints.flatMap((c) => (c.contactId ? [c.contactId] : [])))];
  const orgIds = [...new Set(complaints.flatMap((c) => (!c.contactId && c.organizationId ? [c.organizationId] : [])))];
  const later = complaints.length
    ? await prisma.crmInteraction.findMany({
        where: {
          dateInteraction: { gte: complaints[complaints.length - 1].dateInteraction },
          OR: [{ contactId: { in: contactIds } }, { organizationId: { in: orgIds } }],
        },
        select: { dateInteraction: true, contactId: true, organizationId: true, contenu: true },
      })
    : [];
  const rows = complaintFollowUps(
    complaints.map((c) => ({
      id: c.id,
      date: c.dateInteraction,
      partyKey: partyKey(c),
      label: c.contact ? `${c.contact.prenom ?? ""} ${c.contact.nom}`.trim() : (c.organization?.nom ?? "Sans contact"),
    })),
    later.map((i) => ({ date: i.dateInteraction, partyKey: partyKey(i), isComplaint: i.contenu.startsWith(SITE_COMPLAINT_PREFIX) }))
  );
  const received = rows.filter((r) => r.date >= du && r.date <= au);
  const pending = rows.filter((r) => !r.suiviLe).sort((a, b) => a.date.getTime() - b.date.getTime());
  const followedInPeriod = rows.filter((r) => r.suiviLe && r.suiviLe >= du && r.suiviLe <= au);
  const delay = averageFollowUpDays(followedInPeriod);
  const contactOf = new Map(complaints.map((c) => [c.id, c.contactId]));

  return {
    type: "CRM_RECLAMATIONS",
    titre: "Réclamations clients",
    moduleHref: "/crm/contacts",
    du,
    au,
    indicators: [
      { label: "Reçues sur la période", value: String(received.length) },
      { label: "Sans suite (12 derniers mois)", value: String(pending.length), warn: pending.length > 0 },
      { label: "Suivies sur la période", value: String(followedInPeriod.length) },
      { label: "Délai moyen de première suite", value: delay === null ? "—" : `${delay} j` },
    ],
    lists: [
      {
        title: "Sans suite",
        empty: "Toutes les réclamations ont eu une suite.",
        items: pending.slice(0, LIST_MAX).map((r) => ({
          label: r.label,
          detail: `reçue le ${formatLomeDate(r.date)}, il y a ${ageInDays(r.date, now)} j`,
          href: contactOf.get(r.id) ? `/crm/contacts/${contactOf.get(r.id)}` : undefined,
          warn: true,
        })),
      },
    ],
    note: "Réclamations reçues depuis le site AfriSime. Une réclamation est considérée comme suivie dès qu'un échange ultérieur avec ce contact est enregistré dans le CRM.",
  };
}

async function purchaseRequests(ctx: LinkedContext, du: Date, au: Date, now: Date): Promise<LinkedData> {
  const scope = { type: "ACHAT" as const, ...(ctx.departmentId ? { departmentId: ctx.departmentId } : {}) };
  const [pending, approved, rejected, linked, devise] = await Promise.all([
    prisma.adminRequest.findMany({
      where: { ...scope, statut: "EN_ATTENTE" },
      select: { id: true, titre: true, montant: true, createdAt: true },
      orderBy: { createdAt: "asc" },
      take: 100,
    }),
    prisma.adminRequest.count({ where: { ...scope, statut: "APPROUVEE", updatedAt: { gte: du, lte: au } } }),
    prisma.adminRequest.count({ where: { ...scope, statut: "REJETEE", updatedAt: { gte: du, lte: au } } }),
    prisma.adminRequest.count({ where: { activityInstanceId: ctx.instanceId } }),
    getOrganizationDevise(),
  ]);
  const pendingTotal = pending.reduce((s, r) => s + (r.montant ? Number(r.montant) : 0), 0);
  return {
    type: "DEMANDES_ACHAT",
    titre: ctx.departmentId ? "Demandes d'achat du département" : "Demandes d'achat",
    moduleHref: "/demandes",
    du,
    au,
    indicators: [
      { label: "En attente", value: String(pending.length), warn: pending.some((r) => ageInDays(r.createdAt, now) > 7) },
      { label: "Montant en attente", value: formatMontant(Math.round(pendingTotal), devise) },
      { label: "Approuvées / rejetées sur la période", value: `${approved} / ${rejected}` },
      { label: "Créées depuis cette activité", value: String(linked) },
    ],
    lists: [
      {
        title: "En attente de validation",
        empty: "Aucune demande d'achat en attente.",
        items: pending.slice(0, LIST_MAX).map((r) => ({
          label: r.titre,
          detail: `${r.montant ? `${formatMontant(Number(r.montant), devise)} · ` : ""}déposée il y a ${ageInDays(r.createdAt, now)} j`,
          href: `/demandes/${r.id}`,
          warn: ageInDays(r.createdAt, now) > 7,
        })),
      },
    ],
  };
}

/** Données liées de l'occurrence, ou null si le modèle n'en a pas. */
export async function loadLinkedData(type: LienDonnees, ctx: LinkedContext, now: Date = new Date()): Promise<LinkedData | null> {
  if (type === "AUCUNE") return null;
  const { du, au } = await periodFor(ctx, now);
  if (isAfrigesLien(type)) return loadAfrigesData(type, du, au, ctx.afrigesPointDeVente ?? null, ctx.instanceId);
  switch (type) {
    case "CRM_PIPELINE":
      return crmPipeline(ctx, du, au, now);
    case "CRM_RECLAMATIONS":
      return crmComplaints(du, au, now);
    case "DEMANDES_ACHAT":
      return purchaseRequests(ctx, du, au, now);
  }
}

export function toSnapshot(data: LinkedData): LinkedDataSnapshot {
  return {
    titre: data.titre,
    du: data.du.toISOString(),
    au: data.au.toISOString(),
    indicateurs: data.indicators.map(({ label, value }) => ({ label, value })),
    ...(data.lists.some((l) => l.keep)
      ? {
          listes: data.lists
            .filter((l) => l.keep)
            .map((l) => ({ titre: l.title, total: l.total, elements: l.items.map(({ label, detail, warn }) => ({ label, detail, warn })) })),
        }
      : {}),
    ...(data.erreur ? { erreur: data.erreur } : {}),
  };
}
