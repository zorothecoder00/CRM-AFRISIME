/**
 * Donnees de demonstration pour les captures du guide d'utilisation (/guide) :
 * organisations, contacts, opportunites CRM, et un contact externe relie au
 * projet de demo avec un acces portail active. Idempotent (ids fixes, upsert).
 *
 * LOCAL UNIQUEMENT — refuse de tourner si DATABASE_URL ne pointe pas sur
 * localhost (meme principe que "never seed production" : le compte portail
 * cree ici a un mot de passe public).
 *
 * Usage : npx tsx scripts/seed-guide-demo.ts
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { computeOccurrences, expandHolidays, type ScheduleRule } from "../src/lib/activities/recurrence";
import { addCivilDays, todayCivil } from "../src/lib/activities/time";
import { evaluateObjective, hasObjective } from "../src/lib/activities/objectives";

const DEMO_PROJECT_ID = "demo-project-refonte-site";
export const GUIDE_PORTAL_EMAIL = "afi.amegah@demo.local";
export const GUIDE_PORTAL_PASSWORD = "Password123!";

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
    throw new Error("seed-guide-demo : DATABASE_URL ne pointe pas sur une base locale — abandon.");
  }

  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@afriflow.local" } });
  const dg = await prisma.user.findUniqueOrThrow({ where: { email: "dg@afriflow.local" } });
  await prisma.project.findUniqueOrThrow({ where: { id: DEMO_PROJECT_ID } });
  const orgId = admin.organizationId;

  const organizations = [
    { id: "guide-org-kekeli", nom: "Fondation Kekeli", type: "INSTITUTION" as const, secteur: "Développement communautaire" },
    { id: "guide-org-sahel", nom: "Sahel Agritech SARL", type: "ENTREPRISE" as const, secteur: "Agro-industrie" },
    { id: "guide-org-lome", nom: "Lomé Distribution", type: "FOURNISSEUR" as const, secteur: "Équipements informatiques" },
    { id: "guide-org-horizon", nom: "Horizon Impact Capital", type: "INVESTISSEUR" as const, secteur: "Investissement à impact" },
  ];
  for (const o of organizations) {
    await prisma.crmOrganization.upsert({
      where: { id: o.id },
      update: {},
      create: { ...o, createdById: dg.id, ownerId: dg.id, platformOrganizationId: orgId },
    });
  }

  const contacts = [
    { id: "guide-contact-afi", prenom: "Afi", nom: "Amegah", email: GUIDE_PORTAL_EMAIL, fonction: "Chargée de programmes", type: "PARTENAIRE" as const, organizationId: "guide-org-kekeli" },
    { id: "guide-contact-kossi", prenom: "Kossi", nom: "Mensah", email: "kossi.mensah@demo.local", fonction: "Directeur commercial", type: "CLIENT" as const, organizationId: "guide-org-sahel" },
    { id: "guide-contact-ama", prenom: "Ama", nom: "Kpodar", email: "ama.kpodar@demo.local", fonction: "Responsable des ventes", type: "FOURNISSEUR" as const, organizationId: "guide-org-lome" },
    { id: "guide-contact-moussa", prenom: "Moussa", nom: "Traoré", email: "moussa.traore@demo.local", fonction: "Chargé d'investissement", type: "INVESTISSEUR" as const, organizationId: "guide-org-horizon" },
  ];
  for (const c of contacts) {
    await prisma.crmContact.upsert({
      where: { id: c.id },
      update: {},
      create: { ...c, createdById: dg.id, ownerId: dg.id, platformOrganizationId: orgId },
    });
  }

  const inDays = (d: number) => new Date(Date.now() + d * 86_400_000);
  const opportunities = [
    { id: "guide-opp-1", nom: "Plateforme de suivi des coopératives", contactId: "guide-contact-kossi", organizationId: "guide-org-sahel", statut: "NOUVEAU" as const, montantEstime: 4_500_000, probabilite: 20, dateClotureEstimee: inDays(60) },
    { id: "guide-opp-2", nom: "Formation des agents de terrain", contactId: "guide-contact-afi", organizationId: "guide-org-kekeli", statut: "QUALIFICATION" as const, montantEstime: 2_800_000, probabilite: 40, dateClotureEstimee: inDays(45) },
    { id: "guide-opp-3", nom: "Programme d'inclusion numérique", contactId: "guide-contact-moussa", organizationId: "guide-org-horizon", statut: "PROPOSITION" as const, montantEstime: 18_000_000, probabilite: 55, dateClotureEstimee: inDays(30) },
    { id: "guide-opp-4", nom: "Équipement du centre de Kara", contactId: "guide-contact-ama", organizationId: "guide-org-lome", statut: "NEGOCIATION" as const, montantEstime: 7_200_000, probabilite: 75, dateClotureEstimee: inDays(15) },
    { id: "guide-opp-5", nom: "Étude de marché régionale", contactId: "guide-contact-kossi", organizationId: "guide-org-sahel", statut: "GAGNEE" as const, montantEstime: 3_100_000, probabilite: 100, dateClotureEstimee: inDays(-10) },
  ];
  for (const o of opportunities) {
    await prisma.crmOpportunity.upsert({
      where: { id: o.id },
      update: {},
      create: { ...o, ownerId: dg.id, createdById: dg.id, platformOrganizationId: orgId },
    });
  }

  // Partie prenante reliee au projet de demo : c'est ce lien qui autorise
  // le contact a voir le projet dans son portail (portal-authorization.ts).
  await prisma.stakeholder.upsert({
    where: { id: "guide-stakeholder-afi" },
    update: {},
    create: {
      id: "guide-stakeholder-afi",
      nom: "Afi Amegah",
      contactId: "guide-contact-afi",
      organisation: "Fondation Kekeli",
      categorie: "Partenaire",
      influence: "ELEVE",
      interet: "ELEVE",
      createdById: dg.id,
      organizationId: orgId,
    },
  });
  const link = await prisma.stakeholderProject.findFirst({
    where: { stakeholderId: "guide-stakeholder-afi", projectId: DEMO_PROJECT_ID },
  });
  if (!link) {
    await prisma.stakeholderProject.create({
      data: { stakeholderId: "guide-stakeholder-afi", projectId: DEMO_PROJECT_ID, role: "Partenaire financier", organizationId: orgId },
    });
  }

  await prisma.portalAccount.upsert({
    where: { contactId: "guide-contact-afi" },
    update: { isActive: true },
    create: {
      contactId: "guide-contact-afi",
      email: GUIDE_PORTAL_EMAIL,
      passwordHash: await bcrypt.hash(GUIDE_PORTAL_PASSWORD, 10),
      activatedAt: new Date(),
      invitedById: dg.id,
      platformOrganizationId: orgId,
    },
  });

  await seedGuideActivities(dg.id);

  console.log("Données de démonstration du guide prêtes.");
}

// ---------------------------------------------------------------------------
// Module « Activités récurrentes » : modèles actifs avec checklist,
// programmations, six semaines d'historique (validées, soumises en retard,
// en retard, non réalisées), 30 jours d'occurrences à venir, et trois cas
// utilisés par les captures : une activité à faire, une en cours
// d'exécution, une soumise en attente de contrôle. Recréé à chaque passage
// (ids fixes « guide-act-* ») pour que les dates restent relatives à
// aujourd'hui.
// ---------------------------------------------------------------------------

const H = 3_600_000;

async function seedGuideActivities(dgId: string) {
  const user = (email: string) => prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } }).then((u) => u.id);
  const [collab, manager, chef] = await Promise.all([
    user("collaborateur@afriflow.local"),
    user("manager@afriflow.local"),
    user("chefprojet@afriflow.local"),
  ]);
  const dept = async (name: string) => (await prisma.department.findFirst({ where: { name }, select: { id: true } }))?.id ?? null;
  const [commercial, infra, direction] = await Promise.all([dept("Département Commercial"), dept("Infrastructure"), dept("Direction Générale")]);

  // Nettoyage des données de démonstration précédentes (cascade : étapes,
  // pièces, soumissions, décisions).
  const oldIds = (await prisma.activityTemplate.findMany({ where: { id: { startsWith: "guide-act-" } }, select: { id: true } })).map((t) => t.id);
  await prisma.activityDelegation.deleteMany({ where: { id: { startsWith: "guide-deleg-" } } });
  await prisma.adminRequest.deleteMany({ where: { id: { startsWith: "guide-req-" } } });
  await prisma.activityInstance.deleteMany({ where: { templateId: { in: oldIds } } });
  await prisma.activitySchedule.deleteMany({ where: { templateId: { in: oldIds } } });
  await prisma.activityTemplate.deleteMany({ where: { id: { in: oldIds } } });
  await prisma.activitySettings.upsert({ where: { id: "default" }, update: {}, create: { id: "default" } });

  type Step = { intitule: string; typeReponse: "CASE" | "TEXTE" | "NOMBRE" | "DATE" | "CHOIX" | "OUI_NON" | "COMMENTAIRE"; obligatoire?: boolean; choix?: string[]; pieceJointeRequise?: boolean; consigne?: string;
    objectifOperateur?: "EGAL" | "AU_MOINS" | "AU_PLUS" | "ENTRE"; objectifValeur?: number; objectifUnite?: string; objectifReponse?: string };
  const templates: {
    id: string; code: string; intitule: string; categorie: "CAISSE" | "STOCK" | "COMMERCIAL" | "FINANCE" | "RELATION_CLIENT";
    departmentId: string | null; priorite: "NORMALE" | "ELEVEE"; statut: "ACTIF" | "BROUILLON"; description: string; livrables: string;
    steps: Step[]; schedule?: Partial<ScheduleRule> & { responsableId: string; superviseurId: string };
  }[] = [
    {
      id: "guide-act-caisse", code: "ACT-0001", intitule: "Clôture journalière des caisses", categorie: "CAISSE", departmentId: commercial, priorite: "ELEVEE", statut: "ACTIF",
      description: "Compter les espèces de chaque caisse, rapprocher avec les ventes et encaissements du jour, justifier tout écart.",
      livrables: "Journal de caisse clôturé ; état des encaissements ; justification des écarts.",
      steps: [
        { intitule: "Compter les espèces de chaque caisse (FCFA)", typeReponse: "NOMBRE" },
        { intitule: "Rapprochement avec le journal des ventes", typeReponse: "CHOIX", choix: ["Conforme", "Écart justifié", "Écart non justifié"], objectifReponse: "Conforme" },
        { intitule: "Joindre le journal de caisse clôturé", typeReponse: "CASE", pieceJointeRequise: true },
        { intitule: "Observations", typeReponse: "COMMENTAIRE", obligatoire: false },
      ],
      schedule: { frequence: "QUOTIDIENNE", joursSemaine: [], heureDebut: "16:00", heureEcheance: "18:00", responsableId: collab, superviseurId: chef },
    },
    {
      id: "guide-act-inventaire", code: "ACT-0002", intitule: "Inventaire tournant", categorie: "STOCK", departmentId: infra, priorite: "NORMALE", statut: "ACTIF",
      description: "Compter un rayon par semaine et comparer avec le stock théorique.",
      livrables: "Fiche d'inventaire et écarts.",
      steps: [
        { intitule: "Rayon inventorié", typeReponse: "TEXTE" },
        { intitule: "Écarts constatés ?", typeReponse: "OUI_NON" },
        { intitule: "Joindre la fiche d'inventaire", typeReponse: "CASE", pieceJointeRequise: true },
      ],
      schedule: { frequence: "HEBDOMADAIRE", joursSemaine: [1], heureDebut: "08:00", heureEcheance: "17:00", responsableId: manager, superviseurId: chef },
    },
    {
      id: "guide-act-ventes", code: "ACT-0003", intitule: "Rapport hebdomadaire des ventes", categorie: "COMMERCIAL", departmentId: commercial, priorite: "NORMALE", statut: "ACTIF",
      description: "Synthèse des ventes et commandes de la semaine, par canal.",
      livrables: "Rapport des ventes et commandes.",
      steps: [
        { intitule: "Chiffre d'affaires de la semaine (FCFA)", typeReponse: "NOMBRE", objectifOperateur: "AU_MOINS", objectifValeur: 3_000_000, objectifUnite: "FCFA" },
        { intitule: "Commentaire sur la tendance", typeReponse: "COMMENTAIRE" },
      ],
      schedule: { frequence: "HEBDOMADAIRE", joursSemaine: [5], heureDebut: "09:00", heureEcheance: "17:00", responsableId: collab, superviseurId: chef },
    },
    {
      id: "guide-act-cloture", code: "ACT-0004", intitule: "Clôture financière mensuelle", categorie: "FINANCE", departmentId: direction, priorite: "ELEVEE", statut: "ACTIF",
      description: "Pièces justificatives, caisses, banques et Mobile Money, créances, situation de trésorerie.",
      livrables: "Situation financière et rapport mensuel.",
      steps: [{ intitule: "Rapport financier mensuel produit", typeReponse: "CASE", pieceJointeRequise: true }],
      schedule: { frequence: "MENSUELLE", regleMensuelle: "DERNIER_JOUR_OUVRE", heureDebut: "08:00", heureEcheance: "18:00", delaiEcheanceJours: 2, responsableId: manager, superviseurId: dgId },
    },
    {
      id: "guide-act-reclamations", code: "ACT-0005", intitule: "Suivi des réclamations", categorie: "RELATION_CLIENT", departmentId: commercial, priorite: "NORMALE", statut: "BROUILLON",
      description: "Fréquence indicative : quotidienne (à confirmer par la Direction).",
      livrables: "Réclamations traitées ou escaladées.",
      steps: [],
    },
  ];

  const today = todayCivil();
  const now = Date.now();
  const holidays = await prisma.holiday.findMany({ select: { date: true, recurrenceAnnuelle: true } });
  const calendar = { joursOuvres: [1, 2, 3, 4, 5, 6], feries: expandHolidays(holidays, addCivilDays(today, -60), addCivilDays(today, 40)) };

  for (const t of templates) {
    await prisma.activityTemplate.create({
      data: {
        id: t.id, code: t.code, intitule: t.intitule, categorie: t.categorie, departmentId: t.departmentId, prioriteDefaut: t.priorite,
        statut: t.statut, description: t.description, livrables: t.livrables, preconfigure: t.statut === "BROUILLON", createdById: dgId,
        responsableId: t.schedule?.responsableId, superviseurId: t.schedule?.superviseurId,
        checklist: { create: t.steps.map((st, i) => ({ ordre: i + 1, intitule: st.intitule, consigne: st.consigne, obligatoire: st.obligatoire ?? true, typeReponse: st.typeReponse, choix: st.choix ?? [], pieceJointeRequise: st.pieceJointeRequise ?? false, objectifOperateur: st.objectifOperateur, objectifValeur: st.objectifValeur, objectifUnite: st.objectifUnite, objectifReponse: st.objectifReponse })) },
      },
    });
    if (!t.schedule) continue;
    const rule: ScheduleRule = {
      frequence: "QUOTIDIENNE", joursSemaine: [], regleMensuelle: "JOUR_FIXE", jourDuMois: null, moisReference: null, intervalle: null, uniteIntervalle: null,
      dateDebut: addCivilDays(today, -42), dateFin: null, heureDebut: "08:00", heureEcheance: "18:00", delaiEcheanceJours: 0, regleJourNonOuvre: "REPORTER",
      ...t.schedule,
    };
    const schedule = await prisma.activitySchedule.create({
      data: {
        id: `${t.id}-prog`, templateId: t.id, frequence: rule.frequence, joursSemaine: rule.joursSemaine, regleMensuelle: rule.regleMensuelle,
        dateDebut: rule.dateDebut, heureDebut: rule.heureDebut, heureEcheance: rule.heureEcheance, delaiEcheanceJours: rule.delaiEcheanceJours,
        regleJourNonOuvre: rule.regleJourNonOuvre, priorite: t.priorite, responsableId: t.schedule.responsableId, superviseurId: t.schedule.superviseurId, createdById: dgId,
      },
    });

    // Étapes à objectif mesurable : renseignées sur l'historique validé
    // (surtout atteint, parfois manqué) pour alimenter les taux d'atteinte.
    const objectiveSteps = (await prisma.activityChecklistStep.findMany({ where: { templateId: t.id }, orderBy: { ordre: "asc" } })).filter((st) =>
      hasObjective(st.typeReponse, st)
    );
    const pastAnswer = (st: (typeof objectiveSteps)[number], i: number) =>
      st.typeReponse === "NOMBRE" ? (i % 4 === 0 ? "2850000" : "3200000") : st.typeReponse === "CHOIX" ? (i % 6 === 0 ? "Écart justifié" : "Conforme") : i % 6 === 0 ? "NON" : "OUI";

    // Historique (jusqu'à hier) et occurrences à venir (à partir de demain).
    const occurrences = [
      ...computeOccurrences(rule, calendar, addCivilDays(today, -42), addCivilDays(today, -1)),
      ...computeOccurrences(rule, calendar, addCivilDays(today, 1), addCivilDays(today, 30)),
    ];
    for (const [i, o] of occurrences.entries()) {
      const base = { scheduleId: schedule.id, templateId: t.id, datePrevue: o.datePrevue, debutLe: o.debutLe, echeanceLe: o.echeanceLe, reportee: o.reportee, priorite: t.priorite, responsableId: t.schedule.responsableId, superviseurId: t.schedule.superviseurId };
      if (o.echeanceLe.getTime() > now) {
        await prisma.activityInstance.create({ data: base });
        continue;
      }
      // Résultats variés mais déterministes : surtout validées à temps.
      const ageDays = (now - o.echeanceLe.getTime()) / (24 * H);
      const kind = i % 10 <= 6 ? "ok" : i % 10 === 7 ? "tard" : ageDays < 7 ? "retard" : "non";
      if (kind === "retard") {
        await prisma.activityInstance.create({ data: base });
      } else if (kind === "non") {
        await prisma.activityInstance.create({ data: { ...base, statut: "NON_REALISEE", motifNonRealisation: "Caissier absent, clôture faite le lendemain.", clotureLe: o.echeanceLe } });
      } else {
        const soumisLe = new Date(o.echeanceLe.getTime() + (kind === "ok" ? -1.5 * H : 3 * H));
        const decideLe = new Date(soumisLe.getTime() + (4 + (i % 5) * 3) * H);
        const inst = await prisma.activityInstance.create({
          data: {
            ...base, statut: "VALIDEE", demarreLe: new Date(soumisLe.getTime() - H), soumiseLe: soumisLe, clotureLe: decideLe,
            steps: {
              create: objectiveSteps.map((st) => ({
                ordre: st.ordre, intitule: st.intitule, obligatoire: st.obligatoire, typeReponse: st.typeReponse, choix: st.choix, pieceJointeRequise: st.pieceJointeRequise,
                objectifOperateur: st.objectifOperateur, objectifValeur: st.objectifValeur, objectifUnite: st.objectifUnite, objectifReponse: st.objectifReponse,
                valeur: pastAnswer(st, i), objectifAtteint: evaluateObjective(st.typeReponse, st, pastAnswer(st, i)),
                fait: true, renseigneParId: t.schedule!.responsableId, renseigneLe: soumisLe,
              })),
            },
          },
        });
        await prisma.activitySubmission.create({
          data: {
            instanceId: inst.id, version: 1, soumisParId: t.schedule.responsableId, soumisLe, dansLesDelais: kind === "ok", contenu: { etapes: [], pieces: [] },
            decisions: { create: { decision: "VALIDEE", decideurId: t.schedule.superviseurId, decideLe } },
          },
        });
      }
    }
  }

  // Cas utilisés par les captures (version 0 : aucune collision avec les occurrences générées).
  const steps = await prisma.activityChecklistStep.findMany({ where: { templateId: "guide-act-caisse" }, orderBy: { ordre: "asc" } });
  // Copie des étapes du modèle (objectifs compris) avec les réponses, comme au démarrage réel.
  const objective = (st: (typeof steps)[number]) => ({
    objectifOperateur: st.objectifOperateur, objectifValeur: st.objectifValeur, objectifValeur2: st.objectifValeur2,
    objectifUnite: st.objectifUnite, objectifReponse: st.objectifReponse,
  });
  const snapshot = (answers: { fait?: boolean; valeur?: string }[]) =>
    steps.map((st, i) => ({
      ordre: st.ordre, intitule: st.intitule, consigne: st.consigne, obligatoire: st.obligatoire, typeReponse: st.typeReponse, choix: st.choix,
      pieceJointeRequise: st.pieceJointeRequise, ...objective(st), objectifAtteint: evaluateObjective(st.typeReponse, st, answers[i]?.valeur ?? null),
      fait: answers[i]?.fait ?? false, valeur: answers[i]?.valeur ?? null,
      renseigneParId: answers[i] ? collab : null, renseigneLe: answers[i] ? new Date(now - 30 * 60_000) : null,
    }));

  // 1. En cours d'exécution (collaborateur) : rapport des ventes, 2 étapes.
  const ventesSteps = await prisma.activityChecklistStep.findMany({ where: { templateId: "guide-act-ventes" }, orderBy: { ordre: "asc" } });
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-encours", scheduleId: "guide-act-ventes-prog", scheduleVersion: 0, templateId: "guide-act-ventes", datePrevue: today,
      debutLe: new Date(now - 2 * H), echeanceLe: new Date(now + 5 * H), priorite: "NORMALE", statut: "EN_COURS", demarreLe: new Date(now - H),
      responsableId: collab, superviseurId: chef,
      steps: {
        create: ventesSteps.map((st, i) => ({
          ordre: st.ordre, intitule: st.intitule, consigne: st.consigne, obligatoire: st.obligatoire, typeReponse: st.typeReponse, choix: st.choix,
          pieceJointeRequise: st.pieceJointeRequise, ...objective(st), objectifAtteint: evaluateObjective(st.typeReponse, st, i === 0 ? "3450000" : null),
          fait: false, valeur: i === 0 ? "3450000" : null,
          renseigneParId: i === 0 ? collab : null, renseigneLe: i === 0 ? new Date(now - 30 * 60_000) : null,
        })),
      },
    },
  });
  // 2. À faire (collaborateur) : la clôture de caisse du jour.
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-afaire", scheduleId: "guide-act-caisse-prog", scheduleVersion: 0, templateId: "guide-act-caisse", datePrevue: today,
      debutLe: new Date(now - H), echeanceLe: new Date(now + 6 * H), priorite: "ELEVEE", responsableId: collab, superviseurId: chef,
    },
  });
  // 2 bis. En retard (collaborateur) : une clôture d'avant-hier jamais soumise.
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-retard", scheduleId: "guide-act-caisse-prog", scheduleVersion: 0, templateId: "guide-act-caisse", datePrevue: addCivilDays(today, -2),
      debutLe: new Date(now - 52 * H), echeanceLe: new Date(now - 50 * H), priorite: "ELEVEE", responsableId: collab, superviseurId: chef,
    },
  });
  // 3. Soumise depuis 30 h, en attente de contrôle (chef de projet superviseur).
  const soumisLe = new Date(now - 30 * H);
  const soumise = await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-soumise", scheduleId: "guide-act-caisse-prog", scheduleVersion: 0, templateId: "guide-act-caisse", datePrevue: addCivilDays(today, -1),
      debutLe: new Date(now - 34 * H), echeanceLe: new Date(now - 28 * H), priorite: "ELEVEE", statut: "SOUMISE", demarreLe: new Date(now - 33 * H), soumiseLe: soumisLe,
      responsableId: collab, superviseurId: chef,
      steps: { create: snapshot([{ valeur: "198500" }, { valeur: "Écart justifié" }, { fait: true }, { valeur: "Écart de 1 500 FCFA : monnaie rendue en trop, client recontacté." }]) },
    },
    include: { steps: { orderBy: { ordre: "asc" } } },
  });
  // Pièce exigée à l'étape 3 (fichier fictif : seul le nom s'affiche sur la capture).
  await prisma.activityAttachment.create({
    data: {
      instanceId: soumise.id, stepId: soumise.steps[2].id, nom: "journal-caisse-14-12.pdf", url: "https://utfs.io/f/guide-demo-journal-caisse",
      mimeType: "application/pdf", sizeBytes: 182_000, uploadedById: collab, createdAt: new Date(now - 31 * H),
    },
  });
  await prisma.activitySubmission.create({
    data: {
      instanceId: soumise.id, version: 1, soumisParId: collab, soumisLe, dansLesDelais: true, commentaire: "Journée chargée, un petit écart expliqué en étape 4.",
      contenu: {
        etapes: soumise.steps.map((st) => ({ id: st.id, ordre: st.ordre, intitule: st.intitule, typeReponse: st.typeReponse, fait: st.fait, valeur: st.valeur, commentaire: null })),
        pieces: [{ nom: "journal-caisse-14-12.pdf" }],
      },
    },
  });
  // 4. Équipe « Caisse » (collaborateur + manager) et une clôture qui lui est
  //    confiée, pas encore prise en charge.
  await prisma.team.upsert({
    where: { id: "guide-team-caisse" },
    update: { nom: "Caisse principale" },
    create: { id: "guide-team-caisse", nom: "Caisse principale", departmentId: commercial ?? direction!, createdById: dgId },
  });
  for (const userId of [collab, manager]) {
    await prisma.teamMember.upsert({
      where: { teamId_userId: { teamId: "guide-team-caisse", userId } },
      update: {},
      create: { teamId: "guide-team-caisse", userId },
    });
  }
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-equipe", scheduleId: "guide-act-caisse-prog", scheduleVersion: 0, templateId: "guide-act-caisse",
      datePrevue: addCivilDays(today, 1), debutLe: new Date(now - 30 * 60_000), echeanceLe: new Date(now + 5 * H), priorite: "ELEVEE",
      equipeId: "guide-team-caisse", superviseurId: chef,
    },
  });
  // 5. Non-réalisation déclarée par le collaborateur, motif en attente d'examen.
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-motif", scheduleId: "guide-act-inventaire-prog", scheduleVersion: 0, templateId: "guide-act-inventaire",
      datePrevue: addCivilDays(today, -3), debutLe: new Date(now - 75 * H), echeanceLe: new Date(now - 66 * H), priorite: "NORMALE",
      statut: "NON_REALISEE", clotureLe: new Date(now - 67 * H), responsableId: collab, superviseurId: chef,
      motifNonRealisation: "Rayon inaccessible : livraison fournisseur en cours de déchargement toute la journée.", motifStatut: "EN_ATTENTE",
    },
  });
  // 6. Clôture validée sur laquelle un contrôle a signalé une anomalie critique.
  const controlee = await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-anomalie", scheduleId: "guide-act-caisse-prog", scheduleVersion: 0, templateId: "guide-act-caisse",
      datePrevue: addCivilDays(today, -4), debutLe: new Date(now - 98 * H), echeanceLe: new Date(now - 96 * H), priorite: "ELEVEE",
      statut: "VALIDEE", demarreLe: new Date(now - 97.5 * H), soumiseLe: new Date(now - 96.5 * H), clotureLe: new Date(now - 90 * H),
      responsableId: collab, superviseurId: chef,
    },
  });
  await prisma.activitySubmission.create({
    data: {
      instanceId: controlee.id, version: 1, soumisParId: collab, soumisLe: new Date(now - 96.5 * H), dansLesDelais: true, contenu: { etapes: [], pieces: [] },
      decisions: { create: { decision: "VALIDEE", decideurId: chef, decideLe: new Date(now - 90 * H) } },
    },
  });
  await prisma.activityAnomaly.create({
    data: {
      instanceId: controlee.id, gravite: "CRITIQUE", signaleParId: dgId, createdAt: new Date(now - 20 * H),
      description: "Écart de 12 000 FCFA entre le comptage déclaré et le relevé de la caisse 2 ; aucun justificatif joint.",
    },
  });
  await prisma.activityAnomaly.create({
    data: {
      instanceId: controlee.id, gravite: "MINEURE", signaleParId: dgId, createdAt: new Date(now - 30 * H), statut: "RESOLUE",
      description: "Journal de caisse joint sans signature du caissier.", reponse: "Journal signé ajouté au dossier.", traiteParId: chef, traiteLe: new Date(now - 26 * H),
    },
  });
  // 7. Données liées : prospection en cours (pipeline CRM) et une demande
  //    d'achat créée depuis l'activité.
  await prisma.activityTemplate.create({
    data: {
      id: "guide-act-prospection", code: "ACT-0006", intitule: "Prospection et fidélisation", categorie: "COMMERCIAL", departmentId: commercial,
      prioriteDefaut: "NORMALE", statut: "ACTIF", createdById: dgId, donneesLiees: "CRM_PIPELINE",
      description: "Relancer les opportunités sans échange récent, préparer les clôtures de la semaine, rendre compte des nouveaux prospects.",
      livrables: "Comptes rendus et nouveaux prospects.",
    },
  });
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-prospection", templateId: "guide-act-prospection", nature: "PONCTUELLE", datePrevue: today,
      debutLe: new Date(now - 2 * H), echeanceLe: new Date(now + 6 * H), priorite: "NORMALE", statut: "EN_COURS", demarreLe: new Date(now - 90 * 60_000),
      responsableId: collab, superviseurId: chef,
    },
  });
  await prisma.adminRequest.create({
    data: {
      id: "guide-req-prospection", type: "ACHAT", titre: "Échantillons pour la tournée clients", montant: 85_000, statut: "EN_ATTENTE",
      description: "Créée depuis l'activité ACT-0006 — Prospection et fidélisation.", demandeurId: collab, departmentId: commercial,
      activityInstanceId: "guide-act-inst-prospection", createdAt: new Date(now - 60 * 60_000),
    },
  });
  // 8. Circuit à deux niveaux : validée par le superviseur, en attente de la Direction.
  await prisma.activityTemplate.create({
    data: {
      id: "guide-act-depenses", code: "ACT-0007", intitule: "Contrôle des dépenses de la semaine", categorie: "FINANCE", departmentId: commercial,
      prioriteDefaut: "ELEVEE", statut: "ACTIF", createdById: dgId, superviseurId: chef,
      niveauxValidation: [{ type: "SUPERVISEUR" }, { type: "DIRECTION" }],
      description: "Rapprocher les dépenses engagées avec les pièces et le budget de la semaine.",
      livrables: "État des dépenses justifiées.",
    },
  });
  const circuit = await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-circuit", templateId: "guide-act-depenses", nature: "PONCTUELLE", datePrevue: addCivilDays(today, -1),
      debutLe: new Date(now - 30 * H), echeanceLe: new Date(now - 20 * H), priorite: "ELEVEE", statut: "SOUMISE",
      demarreLe: new Date(now - 29 * H), soumiseLe: new Date(now - 22 * H), responsableId: collab, superviseurId: chef,
      niveauxValidation: [{ type: "SUPERVISEUR" }, { type: "DIRECTION" }], niveauEnCours: 2, niveauDepuis: new Date(now - 3 * H),
    },
  });
  await prisma.activitySubmission.create({
    data: {
      instanceId: circuit.id, version: 1, soumisParId: collab, soumisLe: new Date(now - 22 * H), dansLesDelais: true,
      commentaire: "Toutes les dépenses ont leur pièce ; un achat de carburant au-dessus du plafond, justifié.",
      contenu: { etapes: [], pieces: [] },
      decisions: { create: { niveau: 1, decision: "VALIDEE", decideurId: chef, decideLe: new Date(now - 3 * H), commentaire: "Pièces complètes." } },
    },
  });
  // 9. Délégation d'auto-validation en vigueur, et une autre révoquée.
  await prisma.activityDelegation.create({
    data: {
      id: "guide-deleg-1", beneficiaireId: collab, templateId: "guide-act-caisse", accordeeParId: dgId,
      debut: new Date(now - 2 * 24 * H), fin: new Date(now + 12 * 24 * H),
      motif: "Superviseure en congés : la caisse principale est tenue seule pendant deux semaines.",
    },
  });
  await prisma.activityDelegation.create({
    data: {
      id: "guide-deleg-2", beneficiaireId: manager, departmentId: commercial, accordeeParId: dgId,
      debut: new Date(now - 30 * 24 * H), fin: new Date(now - 5 * 24 * H), createdAt: new Date(now - 30 * 24 * H),
      motif: "Équipe réduite pendant l'inventaire annuel.", revoqueeLe: new Date(now - 10 * 24 * H), revoqueeParId: dgId,
      motifRevocation: "Inventaire terminé plus tôt que prévu.",
    },
  });
  // 10. Liaison AfriGes comptabilité : contrôle des pièces en cours, étapes
  //     « Nombre » pré-remplies avec les chiffres AfriGes (non encore
  //     enregistrées). Les chiffres viennent de l'AfriGes local au moment de la
  //     capture (AFRIGES_API_URL / AFRIGES_API_KEY du serveur de capture).
  const comptaSteps: { intitule: string; consigne: string; typeReponse: "NOMBRE" | "CASE"; cleAfriges?: string; objectifOperateur?: "EGAL"; objectifValeur?: number; objectifUnite?: string; pieceJointeRequise?: boolean; formatsAutorises?: string[] }[] = [
    { intitule: "Écritures comptables en attente de validation", consigne: "Chiffre proposé depuis AfriGes : vérifiez-le et enregistrez-le.", typeReponse: "NOMBRE", cleAfriges: "ecritures_a_valider", objectifOperateur: "EGAL", objectifValeur: 0, objectifUnite: "écritures" },
    { intitule: "Anomalies examinées", consigne: "Examinez chaque anomalie de la liste « Anomalies à examiner » et indiquez en commentaire celles corrigées et celles justifiées.", typeReponse: "NOMBRE", cleAfriges: "anomalies" },
    { intitule: "Joindre les pièces contrôlées et le relevé des anomalies", consigne: "Factures, bons et reçus de la journée.", typeReponse: "CASE", pieceJointeRequise: true, formatsAutorises: ["PDF", "IMAGE", "TABLEUR"] },
  ];
  await prisma.activityTemplate.create({
    data: {
      id: "guide-act-compta", code: "ACT-0008", intitule: "Contrôle des pièces et opérations de la journée", categorie: "FINANCE", departmentId: direction,
      prioriteDefaut: "NORMALE", statut: "ACTIF", createdById: dgId, responsableId: collab, superviseurId: chef, donneesLiees: "AFRIGES_COMPTA",
      description: "Contrôler les pièces de la journée, les écritures en attente et les anomalies signalées par la comptabilité AfriGes.",
      livrables: "Pièces contrôlées et anomalies signalées.",
      checklist: { create: comptaSteps.map((st, i) => ({ ordre: i + 1, obligatoire: true, ...st })) },
    },
  });
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-compta", templateId: "guide-act-compta", nature: "PONCTUELLE", datePrevue: today,
      debutLe: new Date(now - 2 * H), echeanceLe: new Date(now + 6 * H), priorite: "NORMALE", statut: "EN_COURS", demarreLe: new Date(now - 45 * 60_000),
      responsableId: collab, superviseurId: chef,
      steps: { create: comptaSteps.map((st, i) => ({ ordre: i + 1, obligatoire: true, ...st, pieceJointeRequise: st.pieceJointeRequise ?? false, choix: [], fait: false, valeur: null })) },
    },
  });
  // 12. Liaison AfriGes livraisons : suivi en cours, étapes « Nombre »
  //     pré-remplies (retards, anomalies, commandes à préparer). Les chiffres
  //     viennent de l'AfriGes local ; pour une capture parlante, y créer des
  //     livraisons de démonstration (références « DEMO-GUIDE-… »).
  const livraisonsSteps: { intitule: string; consigne: string; typeReponse: "NOMBRE" | "TEXTE" | "CASE"; obligatoire?: boolean; cleAfriges?: string; objectifOperateur?: "EGAL"; objectifValeur?: number; objectifUnite?: string; formatsAutorises?: string[] }[] = [
    { intitule: "Livraisons en retard", consigne: "Chiffre proposé depuis AfriGes : vérifiez-le et enregistrez-le. Commandes dont la date de livraison souhaitée est dépassée.", typeReponse: "NOMBRE", cleAfriges: "en_retard", objectifOperateur: "EGAL", objectifValeur: 0, objectifUnite: "livraisons" },
    { intitule: "Livraisons en anomalie", consigne: "Chiffre proposé depuis AfriGes : vérifiez-le et enregistrez-le. Arrêts non effectués ou incidents de tournée (liste « Livraisons en anomalie »).", typeReponse: "NOMBRE", cleAfriges: "anomalies", objectifOperateur: "EGAL", objectifValeur: 0, objectifUnite: "livraisons" },
    { intitule: "Commandes à préparer", consigne: "Chiffre proposé depuis AfriGes : vérifiez-le et enregistrez-le. Commandes validées en attente de préparation.", typeReponse: "NOMBRE", cleAfriges: "a_preparer", objectifUnite: "commandes" },
    { intitule: "Actions sur les retards et anomalies", consigne: "Pour chaque retard ou anomalie : cause, client prévenu ou non, nouvelle date. Indiquer « Aucun » le cas échéant.", typeReponse: "TEXTE" },
    { intitule: "Joindre les bons de livraison signés (s'il y en a)", consigne: "Bons signés par les clients pour les livraisons du jour.", typeReponse: "CASE", obligatoire: false, formatsAutorises: ["PDF", "IMAGE"] },
  ];
  await prisma.activityTemplate.create({
    data: {
      id: "guide-act-livraisons", code: "ACT-0009", intitule: "Suivi des livraisons", categorie: "COMMERCIAL", departmentId: commercial,
      prioriteDefaut: "NORMALE", statut: "ACTIF", createdById: dgId, responsableId: collab, superviseurId: chef, donneesLiees: "AFRIGES_LIVRAISONS",
      description: "Point des commandes à préparer, en cours, livrées et en anomalie ; actions sur les retards.",
      livrables: "Retards et anomalies expliqués, clients prévenus.",
      checklist: { create: livraisonsSteps.map((st, i) => ({ ordre: i + 1, obligatoire: st.obligatoire ?? true, ...st, formatsAutorises: st.formatsAutorises ?? [] })) },
    },
  });
  await prisma.activityInstance.create({
    data: {
      id: "guide-act-inst-livraisons", templateId: "guide-act-livraisons", nature: "PONCTUELLE", datePrevue: today,
      debutLe: new Date(now - 2 * H), echeanceLe: new Date(now + 6 * H), priorite: "NORMALE", statut: "EN_COURS", demarreLe: new Date(now - 30 * 60_000),
      responsableId: collab, superviseurId: chef,
      steps: {
        create: livraisonsSteps.map((st, i) => ({
          ordre: i + 1, ...st, obligatoire: st.obligatoire ?? true, pieceJointeRequise: false, formatsAutorises: st.formatsAutorises ?? [], choix: [], fait: false, valeur: null,
        })),
      },
    },
  });

  // 11. Historique validé de ce contrôle (six semaines) : alimente les
  //     indicateurs consolidés (valeurs validées, objectif, écart avec AfriGes).
  const historique = [
    { jours: 42, ecritures: 4, afriges: 4, anomalies: 12 },
    { jours: 35, ecritures: 0, afriges: 0, anomalies: 9 },
    { jours: 28, ecritures: 2, afriges: 2, anomalies: 11 },
    { jours: 21, ecritures: 5, afriges: 5, anomalies: 15 },
    { jours: 14, ecritures: 8, afriges: 8, anomalies: 18 },
    { jours: 7, ecritures: 12, afriges: 15, anomalies: 21 },
  ];
  for (const [i, h] of historique.entries()) {
    const echeanceLe = new Date(now - h.jours * 24 * H);
    const soumisLe = new Date(echeanceLe.getTime() - 2 * H);
    const decideLe = new Date(echeanceLe.getTime() + 3 * H);
    const inst = await prisma.activityInstance.create({
      data: {
        id: `guide-act-inst-compta-h${i}`, templateId: "guide-act-compta", nature: "PONCTUELLE", datePrevue: addCivilDays(today, -h.jours),
        debutLe: new Date(echeanceLe.getTime() - 8 * H), echeanceLe, priorite: "NORMALE", statut: "VALIDEE",
        demarreLe: new Date(soumisLe.getTime() - H), soumiseLe: soumisLe, clotureLe: decideLe, responsableId: collab, superviseurId: chef,
        steps: {
          create: comptaSteps.map((st, n) => {
            const valeur = n === 0 ? h.ecritures : n === 1 ? h.anomalies : null;
            const afriges = n === 0 ? h.afriges : n === 1 ? h.anomalies : null;
            return {
              ordre: n + 1, obligatoire: true, ...st, pieceJointeRequise: st.pieceJointeRequise ?? false, choix: [],
              fait: true, valeur: valeur === null ? null : String(valeur), valeurAfriges: afriges,
              objectifAtteint: n === 0 ? valeur === 0 : null, renseigneParId: collab, renseigneLe: soumisLe,
            };
          }),
        },
      },
    });
    await prisma.activitySubmission.create({
      data: {
        instanceId: inst.id, version: 1, soumisParId: collab, soumisLe, dansLesDelais: true, contenu: { etapes: [], pieces: [] },
        decisions: { create: { decision: "VALIDEE", decideurId: chef, decideLe } },
      },
    });
  }
  console.log("Activités récurrentes de démonstration prêtes.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
