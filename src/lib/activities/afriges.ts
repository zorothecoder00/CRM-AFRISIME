import type { LinkedData, LinkedIndicator } from "@/lib/activities/linked-data";
import { isAfrigesLien, type AfrigesLien } from "@/lib/activities/afriges-catalog";

export { isAfrigesLien, type AfrigesLien };

// Liaisons AfriGes des activités récurrentes (cahier des charges §10 :
// clôture de caisse, suivi des ventes, contrôle des stocks, suivi crédit et
// recouvrement, suivi des livraisons, réapprovisionnement). AfriGes (ERP, base
// séparée) fait foi pour ces chiffres ; ils sont LUS par API. Seule écriture :
// la demande d'achat interne de réapprovisionnement, créée dans AfriGes sur
// clic d'un responsable (createAfrigesPurchaseRequest), toujours en validation
// côté AfriGes. AfriFlow ne crée jamais de vente ni d'encaissement dans
// AfriGes. Côté AfriGes : lib/afriflow.ts et /api/integrations/afriflow/*.
//
// Variables d'environnement :
//   AFRIGES_API_URL  adresse d'AfriGes (ex. https://afriges.example.com)
//   AFRIGES_API_KEY  secret partagé = AFRIFLOW_ERP_SECRET côté AfriGes

export const AFRIGES_SOURCES: Record<AfrigesLien, "CAISSE" | "VENTES" | "STOCK" | "CREDIT" | "LIVRAISONS" | "REAPPRO" | "COMPTA" | "RECLAMATIONS"> = {
  AFRIGES_CAISSE: "CAISSE",
  AFRIGES_VENTES: "VENTES",
  AFRIGES_STOCK: "STOCK",
  AFRIGES_CREDIT: "CREDIT",
  AFRIGES_LIVRAISONS: "LIVRAISONS",
  AFRIGES_REAPPRO: "REAPPRO",
  AFRIGES_COMPTA: "COMPTA",
  AFRIGES_RECLAMATIONS: "RECLAMATIONS",
};

const AFRIGES_TITRES: Record<AfrigesLien, string> = {
  AFRIGES_CAISSE: "Caisse (AfriGes)",
  AFRIGES_VENTES: "Ventes (AfriGes)",
  AFRIGES_STOCK: "Stock (AfriGes)",
  AFRIGES_CREDIT: "Crédit et recouvrement (AfriGes)",
  AFRIGES_LIVRAISONS: "Livraisons (AfriGes)",
  AFRIGES_REAPPRO: "Réapprovisionnement (AfriGes)",
  AFRIGES_COMPTA: "Comptabilité (AfriGes)",
  AFRIGES_RECLAMATIONS: "Réclamations clients (AfriGes)",
};

const TIMEOUT_MS = 10_000;

function config() {
  const url = process.env.AFRIGES_API_URL?.trim();
  const key = process.env.AFRIGES_API_KEY?.trim();
  return url && key ? { url, key } : null;
}

export function afrigesConfigured(): boolean {
  return config() !== null;
}

/** Réponse de GET /api/integrations/afriflow/donnees (contrat défini dans AfriGes lib/afriflow.ts). */
type AfrigesIndicateur = { cle: string; label: string; valeur: number; unite: "FCFA" | "nombre" | "%"; alerte?: boolean };
type AfrigesReponse = {
  titre: string;
  pointDeVente: { code: string; nom: string } | null;
  indicateurs: AfrigesIndicateur[];
  listes: { titre: string; vide: string; total?: number; conserver?: boolean; elements: { libelle: string; detail?: string; alerte?: boolean }[] }[];
  note?: string;
  demandeAchat?: { reference: string; statut: string } | null;
};

async function getJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const cfg = config();
  if (!cfg) throw new AfrigesError("La liaison AfriGes n'est pas configurée (AFRIGES_API_URL, AFRIGES_API_KEY).");
  const url = new URL(path, cfg.url);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${cfg.key}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AfrigesError("AfriGes ne répond pas pour le moment.");
  }
  if (res.status === 401) throw new AfrigesError("AfriGes a refusé la clé de liaison : vérifiez AFRIGES_API_KEY.");
  if (res.status === 404 && params.pdv) throw new AfrigesError(`Point de vente « ${params.pdv} » inconnu dans AfriGes.`);
  if (!res.ok) throw new AfrigesError(`AfriGes a répondu par une erreur (${res.status}).`);
  return (await res.json()) as T;
}

export class AfrigesError extends Error {}

export function formatAfrigesValue(i: Pick<AfrigesIndicateur, "valeur" | "unite">): string {
  const v = i.unite === "FCFA" ? Math.round(i.valeur) : i.valeur;
  const s = v.toLocaleString("fr-FR");
  return i.unite === "FCFA" ? `${s} FCFA` : i.unite === "%" ? `${s} %` : s;
}

/** Points de vente actifs d'AfriGes (paramétrage d'un modèle), ou null si indisponible. */
export async function listAfrigesPointsDeVente(): Promise<{ code: string; nom: string }[] | null> {
  if (!afrigesConfigured()) return null;
  try {
    const data = await getJson<{ pointsDeVente: { code: string; nom: string }[] }>("/api/integrations/afriflow/points-de-vente");
    return data.pointsDeVente.map((p) => ({ code: p.code, nom: p.nom }));
  } catch (error) {
    console.error("[afriges] points de vente indisponibles", error);
    return null;
  }
}

/**
 * Chiffres AfriGes de [du, au] pour l'occurrence. Ne lève jamais : si AfriGes
 * est injoignable ou non configuré, renvoie un bloc vide avec le motif dans
 * `erreur`, pour que la fiche reste utilisable (justificatifs en pièces jointes).
 */
export async function loadAfrigesData(
  type: AfrigesLien,
  du: Date,
  au: Date,
  pointDeVente: string | null,
  occurrence?: string
): Promise<LinkedData> {
  const base = { type, du, au, moduleHref: process.env.AFRIGES_API_URL?.trim() || undefined } as const;
  try {
    const data = await getJson<AfrigesReponse>("/api/integrations/afriflow/donnees", {
      source: AFRIGES_SOURCES[type],
      du: du.toISOString(),
      au: au.toISOString(),
      ...(pointDeVente ? { pdv: pointDeVente } : {}),
      ...(occurrence ? { occurrence } : {}),
    });
    const indicators: LinkedIndicator[] = data.indicateurs.map((i) => ({ label: i.label, value: formatAfrigesValue(i), warn: i.alerte }));
    return {
      ...base,
      titre: data.pointDeVente ? `${data.titre} — ${data.pointDeVente.nom}` : data.titre,
      indicators,
      lists: data.listes.map((l) => ({
        title: l.titre,
        empty: l.vide,
        items: l.elements.map((e) => ({ label: e.libelle, detail: e.detail, warn: e.alerte })),
        total: l.total,
        ...(l.conserver ? { keep: true } : {}),
      })),
      note: data.note,
      external: true,
      valeurs: Object.fromEntries(data.indicateurs.map((i) => [i.cle, i.valeur])),
      ...(type === "AFRIGES_REAPPRO" ? { demandeAchat: data.demandeAchat ?? null } : {}),
    };
  } catch (error) {
    if (!(error instanceof AfrigesError)) console.error("[afriges] données indisponibles", error);
    return {
      ...base,
      titre: AFRIGES_TITRES[type],
      indicators: [],
      lists: [],
      external: true,
      erreur: error instanceof AfrigesError ? error.message : "Données AfriGes indisponibles.",
    };
  }
}

/**
 * Crée dans AfriGes la demande d'achat de réapprovisionnement proposée par son
 * MRP (POST /api/integrations/afriflow/demandes-achat). AfriGes recalcule les
 * quantités, la met en validation et n'en crée qu'une par occurrence : un
 * second appel renvoie la même. Lève AfrigesError avec un message affichable.
 */
export async function createAfrigesPurchaseRequest(params: {
  occurrence: string;
  libelleActivite: string;
  demandeurEmail: string;
  pointDeVente: string | null;
}): Promise<{ reference: string; statut: string; creee: boolean; lignes: number; montantEstimatif: number }> {
  const cfg = config();
  if (!cfg) throw new AfrigesError("La liaison AfriGes n'est pas configurée (AFRIGES_API_URL, AFRIGES_API_KEY).");
  let res: Response;
  try {
    res = await fetch(new URL("/api/integrations/afriflow/demandes-achat", cfg.url), {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        occurrence: params.occurrence,
        libelleActivite: params.libelleActivite,
        demandeurEmail: params.demandeurEmail,
        ...(params.pointDeVente ? { pdv: params.pointDeVente } : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new AfrigesError("AfriGes ne répond pas pour le moment : la demande d'achat n'a pas été créée.");
  }
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (res.status === 401) throw new AfrigesError("AfriGes a refusé la clé de liaison : vérifiez AFRIGES_API_KEY.");
  if (!res.ok) throw new AfrigesError(body?.error ?? `AfriGes a répondu par une erreur (${res.status}).`);
  return body as unknown as { reference: string; statut: string; creee: boolean; lignes: number; montantEstimatif: number };
}
