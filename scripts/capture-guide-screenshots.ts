/**
 * Regenere les captures d'ecran du guide d'utilisation (public/guide/*.jpg).
 *
 * Prerequis (LOCAL uniquement) :
 *   1. base locale seedee : npm run db:seed puis npx tsx scripts/seed-guide-demo.ts
 *   2. serveur lance : NEXTAUTH_URL=http://localhost:3100 npx next dev -p 3100
 *   3. npx tsx scripts/capture-guide-screenshots.ts [id-de-capture...]
 *
 * Les reperes numerotes poses sur les captures correspondent aux legendes
 * de GUIDE_SCREENSHOTS (src/components/guide/guide-screenshots.ts) : meme
 * numero, meme ordre. Un repere introuvable fait echouer le script plutot
 * que de produire une capture incoherente avec sa legende.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;
import { prisma } from "../src/lib/prisma";
import { GUIDE_SCREENSHOTS } from "../src/components/guide/guide-screenshots";

const BASE_URL = process.env.GUIDE_BASE_URL ?? "http://localhost:3100";
const OUT_DIR = path.join(process.cwd(), "public", "guide");
const PASSWORD = "Password123!";
const VIEWPORT = { width: 1440, height: 900 };

type Account = "collaborateur" | "chefprojet" | "dg" | "portail" | null;

type BadgeSide = "top" | "left" | "right" | "topRight" | "inside" | "bottom";

type Shot = {
  id: string;
  account: Account;
  path: () => Promise<string>;
  /** Attente supplementaire avant la capture (contenu charge cote client). */
  ready?: (page: Page) => Promise<void>;
  /**
   * Dezoom (0-1) pour les pages longues : la page est rendue dans une fenetre
   * plus grande puis reduite, l'image reste en 1440×900 et les reperes restent
   * alignes (contrairement a un zoom CSS).
   */
  scale?: number;
  /** Capture sur téléphone (390 × 844, double résolution, écran tactile). */
  device?: "phone";
  /**
   * Position de la pastille de certains reperes (index 1-based), quand
   * l'emplacement par defaut (au-dessus, a gauche) masquerait un element voisin.
   */
  badges?: Record<number, BadgeSide>;
  /** Un locator par repere, dans l'ordre des legendes (1, 2, 3...). */
  markers?: (page: Page) => Locator[];
};

async function firstId<T extends { id: string }>(promise: Promise<T | null>, label: string) {
  const row = await promise;
  if (!row) throw new Error(`Donnee de demo introuvable : ${label}`);
  return row.id;
}

const SHOTS: Shot[] = [
  {
    id: "connexion",
    account: null,
    path: async () => "/login",
    badges: { 1: "left", 2: "left", 3: "right", 4: "left" },
    markers: (p) => [p.locator("#email"), p.locator("#password"), p.getByRole("link", { name: /Mot de passe oublié/ }), p.locator("button[type=submit]")],
  },
  {
    id: "espace-personnel",
    account: "collaborateur",
    path: async () => "/dashboard",
    markers: (p) => [
      p.getByText("Pour vous", { exact: true }).first(),
      p.locator("header").getByRole("link", { name: "Demandes" }),
      p.locator("header button").last(),
      p.getByText(/voici votre briefing/).first(),
    ],
  },
  {
    id: "taches",
    account: "chefprojet",
    path: async () => "/taches?projetId=demo-project-refonte-site",
    badges: { 2: "bottom", 4: "topRight" },
    markers: (p) => [
      p.locator("main select").first(),
      p.locator("main").getByText("Kanban", { exact: true }).first(),
      p.getByRole("button", { name: /Nouvelle tâche/ }).first(),
      p.locator("main table tbody tr").first().locator("td").nth(4),
    ],
  },
  {
    id: "fiche-tache",
    account: "chefprojet",
    path: async () => `/taches/${await firstId(prisma.task.findFirst({ where: { statut: "EN_REVISION", projectId: "demo-project-refonte-site" }, select: { id: true } }), "tache en revision")}`,
    markers: (p) => [
      p.locator("main").getByText("En révision", { exact: true }).first(),
      p.getByRole("button", { name: /Demander un report/ }),
      p.locator("main").getByText("Validation", { exact: true }).first(),
      p.getByRole("button", { name: /Approuver/ }),
      p.getByRole("button", { name: /Refuser/ }),
    ],
  },
  {
    id: "fiche-projet",
    account: "chefprojet",
    path: async () => "/projets/demo-project-refonte-site",
    markers: (p) => [
      p.locator("main").getByText("En cours", { exact: true }).first(),
      p.getByRole("button", { name: /Supprimer/ }).first(),
      p.getByRole("button", { name: /Project Studio/ }).first(),
      p.getByRole("tablist").first(),
    ],
  },
  {
    id: "project-studio",
    account: "chefprojet",
    path: async () => "/projets/studio/demo-project-refonte-site",
    badges: { 2: "left" },
    markers: (p) => [
      p.locator("main").getByText("Conception", { exact: true }).first(),
      p.locator("main").getByRole("button", { name: "Vues", exact: true }).first(),
      p.locator("main").getByText("Kanban", { exact: true }).first(),
    ],
  },
  {
    id: "planning-personnel",
    account: "collaborateur",
    path: async () => "/planning-personnel",
    markers: (p) => [
      p.getByRole("button", { name: /Demander un créneau/ }).first(),
      p.getByRole("button", { name: /Nouvelle activité/ }).first(),
      p.getByText("Semaine", { exact: true }).first(),
      p.getByText("À planifier", { exact: true }).last(),
      p.getByText("Bilan de ma journée", { exact: true }).first(),
    ],
  },
  {
    id: "demande",
    account: "dg",
    path: async () => `/demandes/${await firstId(prisma.adminRequest.findFirst({ where: { validationRun: { isNot: null } }, orderBy: { createdAt: "desc" }, select: { id: true } }), "demande avec circuit")}`,
    markers: (p) => [p.locator("main").getByText("En attente", { exact: true }).first(), p.locator("main").getByText("Circuit de validation", { exact: true })],
  },
  {
    id: "pipeline",
    account: "dg",
    path: async () => "/crm/pipeline",
    badges: { 2: "topRight" },
    markers: (p) => [
      p.locator("main").getByText("Proposition", { exact: true }).first(),
      p.locator("main").getByText("Programme d'inclusion numérique", { exact: true }).first(),
      p.getByRole("button", { name: /Nouvelle opportunité/ }).first(),
    ],
  },
  {
    id: "tableaux-de-bord",
    account: "dg",
    path: async () => "/tableaux-de-bord",
    markers: (p) => [p.locator("header input[type=search]"), p.getByRole("button", { name: /Configurer/ }), p.locator("main").getByText("Tâches en retard", { exact: true }).first()],
  },
  // Module « Activités récurrentes » — données de scripts/seed-guide-demo.ts
  // (seedGuideActivities). Pages longues : zoom réduit pour que les repères
  // tiennent dans le cadre 1440×900.
  {
    id: "activites-mes-activites",
    account: "collaborateur",
    path: async () => "/activites/mes-activites",
    markers: (p) => [
      p.locator("nav[aria-label='Activités récurrentes']"),
      p.locator("main").getByRole("link", { name: /^En retard/ }).locator(".."),
      p.locator("main").getByText("Clôture journalière des caisses").first(),
    ],
  },
  {
    id: "activites-execution",
    account: "collaborateur",
    path: async () => "/activites/occurrences/guide-act-inst-encours",
    scale: 0.72,
    // Boutons de dépôt grisés tant que le composant d'envoi n'est pas prêt.
    ready: async (p) => {
      await p.locator("[data-ut-element='button'][data-state='ready']").first().waitFor({ timeout: 30_000 });
    },
    markers: (p) => [
      p.locator("main").getByText("En cours", { exact: true }).first(),
      p.locator("main li").filter({ hasText: "Chiffre d'affaires de la semaine" }).first().locator("p").first(),
      p.locator("main").getByText("Joindre une pièce").first(),
      p.getByRole("button", { name: /Soumettre/ }),
    ],
  },
  {
    id: "activites-validation",
    account: "chefprojet",
    path: async () => "/activites/occurrences/guide-act-inst-soumise",
    scale: 0.8,
    badges: { 2: "left", 3: "left" },
    markers: (p) => [
      p.locator("main").getByText("Retard de validation", { exact: true }).first(),
      p.locator("#commentaireDecision"),
      p.getByRole("button", { name: "Valider", exact: true }).locator(".."),
    ],
  },
  {
    id: "activites-modele",
    account: "dg",
    path: async () => "/activites/bibliotheque/guide-act-caisse",
    // 0.8 laissait le repère 4 (« Prochaine occurrence ») sous le bord de l'image.
    scale: 0.7,
    badges: { 4: "left" },
    markers: (p) => [
      p.locator("main").getByText("Actif", { exact: true }).first(),
      p.locator("main").getByText("Checklist d'exécution", { exact: true }),
      p.getByRole("button", { name: /^Programmer$/ }),
      p.locator("main").getByText(/^Prochaine occurrence/).first(),
    ],
  },
  {
    id: "activites-tableau-de-bord",
    account: "dg",
    path: async () => "/activites/tableau-de-bord",
    scale: 0.8,
    badges: { 1: "topRight", 2: "right" },
    markers: (p) => [
      p.locator("main form").first(),
      p.locator("main").getByRole("link", { name: /Excel/ }).locator(".."),
      p.locator("main").getByText("Prévues sur la période", { exact: true }),
      p.locator("main").getByText("Indicateurs", { exact: true }),
    ],
  },
  {
    // Historique validé du contrôle comptable (seed-guide-demo, étape 11) : valeurs, objectif, écart AfriGes.
    id: "activites-indicateurs",
    account: "dg",
    path: async () => "/activites/indicateurs",
    scale: 0.66,
    badges: { 1: "topRight", 2: "right", 3: "left", 4: "left", 5: "left" },
    markers: (p) => [
      p.locator("main form").first(),
      p.locator("main").getByRole("link", { name: /Excel/ }).locator(".."),
      p.locator("main").getByText("Par domaine", { exact: true }),
      p.locator("main").getByText("Indicateurs validés", { exact: true }),
      p.locator("main").getByText("Hors objectif à traiter", { exact: true }),
    ],
  },
  {
    id: "activites-ponctuelle",
    account: "dg",
    path: async () => "/activites/mes-activites",
    scale: 0.8,
    ready: async (p) => {
      await p.getByRole("button", { name: /Activité ponctuelle/ }).click();
      await p.getByRole("dialog").waitFor();
      await p.locator("#intitule").fill("Visite du fournisseur Lomé Distribution");
    },
    badges: { 1: "left", 2: "left", 3: "left", 4: "left" },
    markers: (p) => [
      p.locator("#intitule"),
      p.locator("#debut").locator("../.."),
      p.getByRole("dialog").getByRole("button", { name: "Une équipe" }).locator(".."),
      p.getByRole("button", { name: /Créer l'activité/ }),
    ],
  },
  {
    id: "activites-equipe",
    account: "collaborateur",
    path: async () => "/activites/occurrences/guide-act-inst-equipe",
    scale: 0.8,
    badges: { 1: "left" },
    markers: (p) => [
      p.locator("main").getByText(/pas encore prise en charge/).first(),
      p.getByRole("button", { name: /Prendre en charge et démarrer/ }),
    ],
  },
  {
    id: "activites-motif",
    account: "chefprojet",
    path: async () => "/activites/occurrences/guide-act-inst-motif",
    scale: 0.8,
    badges: { 2: "left", 3: "left" },
    markers: (p) => [
      p.locator("main").getByText(/Motif en attente d'examen/).locator(".."),
      p.locator("#commentaireMotif"),
      p.getByRole("button", { name: /Accepter le motif/ }).locator(".."),
    ],
  },
  {
    id: "activites-anomalie",
    account: "dg",
    path: async () => "/activites/occurrences/guide-act-inst-anomalie",
    scale: 0.66,
    badges: { 2: "left", 3: "right" },
    markers: (p) => [
      p.getByRole("button", { name: /Signaler une anomalie/ }),
      p.locator("main li").filter({ hasText: "Écart de 12 000 FCFA" }).first(),
      p.getByRole("button", { name: /Clôturer/ }).first(),
    ],
  },
  {
    id: "activites-circuit",
    account: "dg",
    path: async () => "/activites/occurrences/guide-act-inst-circuit",
    scale: 0.72,
    badges: { 2: "left", 3: "left" },
    markers: (p) => [
      p.locator("main").getByText(/niveau 2\/2/).first(),
      p.getByRole("button", { name: "Valider", exact: true }),
      p.locator("main").getByText("Circuit de validation", { exact: true }).locator(".."),
    ],
  },
  {
    id: "activites-delegations",
    account: "dg",
    path: async () => "/activites/delegations",
    scale: 0.8,
    badges: { 3: "bottom", 4: "topRight" },
    markers: (p) => [
      p.getByRole("button", { name: /Accorder une délégation/ }),
      p.locator("main li").filter({ hasText: "Awa Collaboratrice" }).first().locator("p").first(),
      p.locator("main").getByText("En vigueur", { exact: true }).first(),
      p.getByRole("button", { name: /Révoquer/ }).first(),
    ],
  },
  {
    id: "activites-donnees-liees",
    account: "collaborateur",
    path: async () => "/activites/occurrences/guide-act-inst-prospection",
    scale: 0.66,
    // Les données liées et les demandes sont sous l'exécution : on fait défiler jusqu'à elles.
    ready: async (p) => {
      await p.locator("main").getByText(/^Données liées/).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.evaluate(() => window.scrollBy(0, -40));
    },
    badges: { 2: "left", 3: "left", 4: "left" },
    markers: (p) => [
      p.locator("main").getByText(/^Données liées/).first(),
      // Titre de liste suivi de son nombre, « À relancer (4) » (le chiffre « À relancer (14 j…) » est un autre élément).
      p.locator("main").getByText(/^À relancer\s*\(\d+\)$/).first(),
      p.getByRole("button", { name: /Créer une demande/ }),
      p.locator("main").getByText("Échantillons pour la tournée clients").first(),
    ],
  },
  {
    // Nécessite AfriGes local joignable (AFRIGES_API_URL / AFRIGES_API_KEY du serveur 3100).
    id: "activites-afriges-prefill",
    account: "collaborateur",
    path: async () => "/activites/occurrences/guide-act-inst-compta",
    scale: 0.8,
    ready: async (p) => {
      await p.locator("main").getByText(/^Pré-rempli avec AfriGes/).first().waitFor({ timeout: 60_000 });
      await p.locator("main").getByText(/Écritures comptables en attente de validation/).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.evaluate(() => window.scrollBy(0, -120));
    },
    badges: { 1: "left", 2: "left", 3: "left", 4: "left" },
    markers: (p) => [
      p.locator("main").getByText(/^Objectif/i).first(),
      p.locator("main").getByText(/^Pré-rempli avec AfriGes/).first(),
      p.getByRole("button", { name: /Enregistrer l.étape/ }).first(),
      p.locator("main").getByText(/^Pré-rempli avec AfriGes/).nth(1),
    ],
  },
  {
    id: "activites-afriges-compta",
    account: "collaborateur",
    path: async () => "/activites/occurrences/guide-act-inst-compta",
    scale: 0.6,
    ready: async (p) => {
      await p.locator("main").getByText(/^Données liées/).first().waitFor({ timeout: 60_000 });
      await p.locator("main").getByText(/^Données liées/).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.evaluate(() => window.scrollBy(0, -40));
    },
    badges: { 1: "left", 2: "left", 3: "left", 4: "left" },
    markers: (p) => [
      p.locator("main").getByText(/^Données liées/).first(),
      p.locator("main").getByText("Écritures en attente de validation", { exact: true }).first(),
      p.locator("main").getByText(/^Anomalies à examiner/).first(),
      p.locator("main").getByText(/^Déclaration de TVA/).first(),
    ],
  },
  {
    // Nécessite AfriGes local avec les livraisons de démonstration « DEMO-GUIDE-… ».
    id: "activites-afriges-livraisons",
    account: "collaborateur",
    path: async () => "/activites/occurrences/guide-act-inst-livraisons",
    scale: 0.8,
    ready: async (p) => {
      await p.locator("main").getByText(/^Pré-rempli avec AfriGes/).first().waitFor({ timeout: 60_000 });
      await p.locator("main").getByText("1. Livraisons en retard").first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.evaluate(() => window.scrollBy(0, -70));
    },
    badges: { 1: "left", 2: "left", 3: "left", 4: "left" },
    markers: (p) => [
      p.locator("main").getByText(/^Objectif/i).first(),
      p.locator("main").getByText(/^Pré-rempli avec AfriGes/).first(),
      p.locator("main").getByText(/^Pré-rempli avec AfriGes/).nth(1),
      p.locator("main").getByText("4. Actions sur les retards et anomalies").first(),
    ],
  },
  {
    id: "activites-afriges-livraisons-donnees",
    account: "collaborateur",
    path: async () => "/activites/occurrences/guide-act-inst-livraisons",
    scale: 0.7,
    ready: async (p) => {
      await p.locator("main").getByText(/^Données liées/).first().waitFor({ timeout: 60_000 });
      await p.locator("main").getByText(/^Données liées/).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.evaluate(() => window.scrollBy(0, -40));
    },
    badges: { 1: "left", 2: "left", 3: "left", 4: "left" },
    markers: (p) => [
      p.locator("main").getByText(/^Données liées/).first(),
      p.locator("main").getByText("Livraisons en retard (date souhaitée dépassée)", { exact: true }).first(),
      p.locator("main").getByText(/^Livraisons en anomalie\s*\(\d+\)$/).first(),
      p.locator("main").getByText(/^À préparer\s*\(\d+\)$/).first(),
    ],
  },
  // Versions téléphone des autres chapitres (sélecteur ordinateur / téléphone du guide).
  {
    id: "connexion-mobile",
    account: null,
    device: "phone",
    path: async () => "/login",
    badges: { 1: "inside", 2: "inside", 3: "left", 4: "inside" },
    markers: (p) => [p.locator("#email"), p.locator("#password"), p.getByRole("link", { name: /Mot de passe oublié/ }), p.locator("button[type=submit]")],
  },
  {
    id: "espace-personnel-mobile",
    account: "collaborateur",
    device: "phone",
    path: async () => "/dashboard",
    badges: { 1: "bottom", 3: "bottom" },
    markers: (p) => [
      p.locator("header button").first(),
      p.locator("header").getByRole("link", { name: "Demandes" }),
      p.locator("header button").last(),
      p.getByText(/voici votre briefing/).first(),
    ],
  },
  {
    id: "taches-mobile",
    account: "chefprojet",
    device: "phone",
    path: async () => "/taches?projetId=demo-project-refonte-site",
    badges: { 1: "right", 2: "topRight", 3: "left" },
    markers: (p) => [
      p.locator("main select").nth(2),
      p.locator("main").getByText("Kanban", { exact: true }).first().locator("../.."),
      p.getByRole("button", { name: /Nouvelle tâche/ }).first(),
    ],
  },
  {
    id: "fiche-tache-mobile",
    account: "chefprojet",
    device: "phone",
    path: async () => `/taches/${await firstId(prisma.task.findFirst({ where: { statut: "EN_REVISION", projectId: "demo-project-refonte-site" }, select: { id: true } }), "tache en revision")}`,
    ready: async (p) => {
      await p.locator("main").getByText("Validation", { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      await p.evaluate(() => window.scrollBy(0, -70));
    },
    badges: { 2: "bottom", 3: "right" },
    markers: (p) => [
      p.locator("main").getByText("Validation", { exact: true }).first(),
      p.getByRole("button", { name: /Approuver/ }),
      p.getByRole("button", { name: /Refuser/ }),
    ],
  },
  {
    id: "fiche-projet-mobile",
    account: "chefprojet",
    device: "phone",
    path: async () => "/projets/demo-project-refonte-site",
    badges: { 3: "right", 4: "bottom" },
    markers: (p) => [
      p.locator("main").getByText("En cours", { exact: true }).first(),
      p.getByRole("button", { name: /Supprimer/ }).first(),
      p.getByRole("button", { name: /Project Studio/ }).first(),
      p.getByRole("tablist").first(),
    ],
  },
  {
    id: "project-studio-mobile",
    account: "chefprojet",
    device: "phone",
    path: async () => "/projets/studio/demo-project-refonte-site",
    badges: { 2: "topRight" },
    markers: (p) => [
      p.locator("main").getByText("Conception", { exact: true }).first(),
      p.locator("main").getByRole("button", { name: "Vues", exact: true }).first().locator(".."),
    ],
  },
  {
    id: "planning-personnel-mobile",
    account: "collaborateur",
    device: "phone",
    path: async () => "/planning-personnel",
    badges: { 2: "topRight", 4: "right" },
    markers: (p) => [
      p.getByRole("button", { name: /Demander un créneau/ }).first(),
      p.getByRole("button", { name: /Nouvelle activité/ }).first(),
      p.getByText("Semaine", { exact: true }).first(),
      p.getByText("Bilan de ma journée", { exact: true }).first(),
    ],
  },
  {
    id: "demande-mobile",
    account: "dg",
    device: "phone",
    path: async () => `/demandes/${await firstId(prisma.adminRequest.findFirst({ where: { validationRun: { isNot: null } }, orderBy: { createdAt: "desc" }, select: { id: true } }), "demande avec circuit")}`,
    markers: (p) => [p.locator("main").getByText("En attente", { exact: true }).first(), p.locator("main").getByText("Circuit de validation", { exact: true })],
  },
  {
    id: "pipeline-mobile",
    account: "dg",
    device: "phone",
    path: async () => "/crm/pipeline",
    badges: { 1: "right", 2: "right" },
    markers: (p) => [
      p.locator("main").getByText("Nouveau", { exact: true }).first(),
      p.locator("main").getByText("Plateforme de suivi des coopératives", { exact: true }).first(),
      p.getByRole("button", { name: /Nouvelle opportunité/ }).first(),
    ],
  },
  {
    id: "tableaux-de-bord-mobile",
    account: "dg",
    device: "phone",
    path: async () => "/tableaux-de-bord",
    markers: (p) => [
      p.locator("header").getByRole("link", { name: "Recherche" }),
      p.getByRole("button", { name: /Configurer/ }),
      p.locator("main").getByText("Tâches en retard", { exact: true }).first(),
    ],
  },
  {
    id: "portail-mobile",
    account: "portail",
    device: "phone",
    path: async () => "/portail",
    badges: { 1: "right", 2: "topRight", 3: "topRight" },
    markers: (p) => [
      p.getByRole("link", { name: "Actualités", exact: true }).first(),
      p.getByText("Mes projets", { exact: true }).last(),
      p.getByRole("button", { name: /Déconnexion/ }).first(),
    ],
  },
  // Versions téléphone (390 × 844).
  {
    id: "activites-mobile-mes-activites",
    account: "collaborateur",
    device: "phone",
    badges: { 2: "topRight" },
    path: async () => "/activites/mes-activites",
    markers: (p) => [
      p.locator("main").getByRole("link", { name: /^En retard/ }).locator(".."),
      p.locator("main ul li").first(),
    ],
  },
  {
    id: "activites-mobile-execution",
    account: "collaborateur",
    device: "phone",
    badges: { 2: "left" },
    path: async () => "/activites/occurrences/guide-act-inst-encours",
    ready: async (p) => {
      await p.locator("main").getByText("Exécution", { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
      // Les boutons d'envoi de fichier s'activent une fois leur configuration chargée.
      await p.waitForFunction(() => !document.querySelector("[data-ut-element='button'][data-state='readying']"), null, { timeout: 15_000 }).catch(() => {});
      await p.waitForTimeout(1500);
    },
    markers: (p) => [
      p.locator("main li").filter({ hasText: "Chiffre d'affaires de la semaine" }).first().locator("p").first(),
      p.locator("main").getByText("Joindre une pièce").first(),
    ],
  },
  {
    id: "activites-mobile-equipe",
    account: "collaborateur",
    device: "phone",
    badges: { 1: "right" },
    path: async () => "/activites/occurrences/guide-act-inst-equipe",
    markers: (p) => [p.getByRole("button", { name: /Prendre en charge et démarrer/ })],
  },
  {
    id: "activites-mobile-tableau-de-bord",
    account: "dg",
    device: "phone",
    badges: { 1: "right", 3: "topRight" },
    path: async () => "/activites/tableau-de-bord",
    markers: (p) => [
      p.getByRole("button", { name: /^Filtres/ }),
      p.locator("main").getByRole("link", { name: /Excel/ }).locator(".."),
      p.locator("main").getByText("Prévues sur la période", { exact: true }).locator("../../.."),
    ],
  },
  {
    id: "portail",
    account: "portail",
    path: async () => "/portail",
    badges: { 1: "bottom", 2: "left" },
    markers: (p) => [
      p.getByRole("link", { name: "Accueil", exact: true }).first(),
      p.getByText("Mes projets", { exact: true }).last(),
      p.getByRole("button", { name: /Déconnexion/ }).first(),
    ],
  },
];

async function login(context: BrowserContext, account: Exclude<Account, null>) {
  const page = await context.newPage();
  if (account === "portail") {
    await page.goto(`${BASE_URL}/portail/connexion`, { waitUntil: "networkidle" });
    await page.fill("#email", "afi.amegah@demo.local");
    await page.fill("#password", PASSWORD);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/portail(\/|$)(?!connexion)/, { timeout: 120_000 });
  } else {
    // Attendre l'hydratation : sur un serveur de dev qui vient de compiler
    // la page, remplir les champs trop tot laisse l'etat React vide et le
    // formulaire envoie des identifiants vides.
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.fill("#email", `${account}@afriflow.local`);
    await page.fill("#password", PASSWORD);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/dashboard/, { timeout: 120_000 });
  }
  await page.close();
}

async function annotate(page: Page, markers: Locator[], shotId: string, sides: BadgeSide[] = []) {
  const boxes = [];
  for (const [i, marker] of markers.entries()) {
    const box = await marker.boundingBox();
    if (!box) throw new Error(`[${shotId}] repere ${i + 1} introuvable ou invisible`);
    boxes.push(box);
  }
  await page.evaluate(({ list, sides }) => {
    for (const [i, b] of list.entries()) {
      const side = sides[i] ?? "top";
      const pos =
        side === "left"
          ? { left: b.x - 34, top: b.y + b.height / 2 - 13 }
          : side === "right"
            ? { left: b.x + b.width + 10, top: b.y + b.height / 2 - 13 }
            : side === "topRight"
              ? { left: b.x + b.width - 20, top: b.y >= 36 ? b.y - 34 : b.y + b.height + 8 }
              : side === "inside"
                ? { left: b.x + 8, top: b.y + b.height / 2 - 13 }
                : side === "bottom"
                  ? { left: b.x, top: b.y + b.height + 6 }
              : { left: Math.max(2, b.x - 6), top: b.y >= 36 ? b.y - 34 : b.y + b.height + 8 };
      const ring = document.createElement("div");
      Object.assign(ring.style, {
        position: "fixed", left: `${b.x - 4}px`, top: `${b.y - 4}px`, width: `${b.width + 8}px`, height: `${b.height + 8}px`,
        border: "2.5px solid #e08a12", borderRadius: "8px", zIndex: "2147483646", pointerEvents: "none",
      });
      const badge = document.createElement("div");
      badge.textContent = String(i + 1);
      Object.assign(badge.style, {
        // Pastille au-dessus du cadre (ou dessous si pas la place) pour ne
        // jamais masquer le texte de l'element signale.
        position: "fixed", left: `${pos.left}px`, top: `${pos.top}px`, width: "26px", height: "26px",
        borderRadius: "50%", background: "#e08a12", color: "#fff", font: "700 14px/26px system-ui, sans-serif", textAlign: "center",
        boxShadow: "0 1px 4px rgba(0,0,0,.35)", zIndex: "2147483647", pointerEvents: "none",
      });
      document.body.append(ring, badge);
    }
  }, { list: boxes, sides });
}

// Une seule connexion par compte : la connexion est limitee a 8 tentatives
// par e-mail et par 10 minutes (src/lib/auth.ts), se reconnecter a chaque
// capture declenchait RATE_LIMITED.
const sessions = new Map<Exclude<Account, null>, StorageState>();

async function capture(browser: Browser, shot: Shot) {
  const contextOptions = { viewport: VIEWPORT, colorScheme: "light" as const, locale: "fr-FR" };
  if (shot.account && !sessions.has(shot.account)) {
    const loginContext = await browser.newContext(contextOptions);
    await login(loginContext, shot.account);
    sessions.set(shot.account, await loginContext.storageState());
    await loginContext.close();
  }
  const scale = shot.scale ?? 1;
  const context = await browser.newContext({
    ...contextOptions,
    ...(shot.device === "phone"
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: Math.round(VIEWPORT.width / scale), height: Math.round(VIEWPORT.height / scale) }, deviceScaleFactor: scale }),
    storageState: shot.account ? sessions.get(shot.account) : undefined,
  });
  try {
    const page = await context.newPage();
    await page.goto(`${BASE_URL}${await shot.path()}`, { waitUntil: "networkidle", timeout: 180_000 });
    // Masque l'indicateur de dev Next.js et les toasts eventuels.
    await page.addStyleTag({ content: "nextjs-portal, [data-sonner-toaster] { display: none !important; }" });
    await shot.ready?.(page);
    await page.waitForTimeout(800);
    if (process.env.GUIDE_NO_MARKERS) {
      await page.screenshot({ path: path.join(OUT_DIR, `${shot.id}.jpg`), type: "jpeg", quality: 82 });
      console.log(`✓ ${shot.id} (sans reperes)`);
      return;
    }
    const legend = GUIDE_SCREENSHOTS[shot.id]?.markers ?? [];
    const markers = shot.markers?.(page) ?? [];
    if (markers.length !== legend.length) {
      throw new Error(`[${shot.id}] ${markers.length} repere(s) poses pour ${legend.length} legende(s)`);
    }
    const sides = markers.map((_, i) => shot.badges?.[i + 1] ?? "top");
    if (markers.length) await annotate(page, markers, shot.id, sides);
    await page.screenshot({ path: path.join(OUT_DIR, `${shot.id}.jpg`), type: "jpeg", quality: 82 });
    console.log(`✓ ${shot.id}`);
  } finally {
    await context.close();
  }
}

async function main() {
  const only = process.argv.slice(2);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // Interface du navigateur en francais (format des champs date, etc.).
  const browser = await chromium.launch({ args: ["--lang=fr-FR"] });
  try {
    for (const shot of SHOTS.filter((s) => only.length === 0 || only.includes(s.id))) {
      await capture(browser, shot);
    }
  } finally {
    await browser.close();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
