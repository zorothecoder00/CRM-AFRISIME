import { z } from "zod";

// Module « Activités récurrentes » — Phase 1.

const optionalId = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));
const optionalText = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure au format HH:MM");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");

export const PRIORITES = ["BASSE", "NORMALE", "ELEVEE", "URGENTE"] as const;
export const LIENS_DONNEES = [
  "AUCUNE",
  "CRM_PIPELINE",
  "CRM_RECLAMATIONS",
  "DEMANDES_ACHAT",
  "AFRIGES_CAISSE",
  "AFRIGES_VENTES",
  "AFRIGES_STOCK",
  "AFRIGES_CREDIT",
  "AFRIGES_LIVRAISONS",
  "AFRIGES_REAPPRO",
  "AFRIGES_COMPTA",
  "AFRIGES_RECLAMATIONS",
] as const;
export const FREQUENCES = [
  "QUOTIDIENNE",
  "HEBDOMADAIRE",
  "MENSUELLE",
  "TRIMESTRIELLE",
  "SEMESTRIELLE",
  "ANNUELLE",
  "PERSONNALISEE",
] as const;

// Circuit de validation (1 à 3 niveaux) — règles dans src/lib/activities/validation-circuit.ts.
export const NIVEAU_TYPES_SCHEMA = ["SUPERVISEUR", "RESPONSABLE_DEPARTEMENT", "DIRECTION", "PERSONNE"] as const;
export const niveauxValidationSchema = z
  .array(
    z.object({
      type: z.enum(NIVEAU_TYPES_SCHEMA),
      userId: optionalId,
    })
  )
  .min(1, "Au moins un niveau de validation.")
  .max(3, "Trois niveaux au plus.")
  .superRefine((levels, ctx) => {
    levels.forEach((l, i) => {
      if (l.type === "PERSONNE" && !l.userId) {
        ctx.addIssue({ code: "custom", message: `Niveau ${i + 1} : choisissez la personne.`, path: [i, "userId"] });
      }
    });
    const people = levels.filter((l) => l.type === "PERSONNE").map((l) => l.userId);
    if (new Set(people).size !== people.length) {
      ctx.addIssue({ code: "custom", message: "Une même personne ne peut pas valider deux niveaux." });
    }
  })
  .transform((levels) => levels.map((l) => (l.type === "PERSONNE" ? { type: l.type, userId: l.userId } : { type: l.type })));

export const activityTemplateSchema = z
  .object({
    intitule: z.string().trim().min(3, "Intitulé trop court").max(200),
    description: optionalText,
    categorie: z.string({ message: "Catégorie requise" }).min(1, "Catégorie requise"),
    departmentId: optionalId,
    prioriteDefaut: z.enum(PRIORITES),
    responsableId: optionalId,
    equipeId: optionalId,
    superviseurId: optionalId,
    livrables: optionalText,
    indicateurs: optionalText,
    circuitValidation: optionalText,
    niveauxValidation: niveauxValidationSchema.default([{ type: "SUPERVISEUR" }]),
    donneesLiees: z.enum(LIENS_DONNEES).default("AUCUNE"),
    afrigesPointDeVente: optionalText,
  })
  .refine((d) => !d.responsableId || d.responsableId !== d.superviseurId, {
    message: "Le superviseur doit être différent du responsable d'exécution.",
    path: ["superviseurId"],
  })
  .refine((d) => !(d.responsableId && d.equipeId), {
    message: "Choisissez une personne ou une équipe, pas les deux.",
    path: ["equipeId"],
  });
export type ActivityTemplateInput = z.input<typeof activityTemplateSchema>;

export const activityTemplateStatutSchema = z
  .object({
    templateId: z.string().min(1),
    statut: z.enum(["BROUILLON", "ACTIF", "SUSPENDU", "ARCHIVE"]),
    motif: optionalText,
  })
  .refine((d) => !["SUSPENDU", "ARCHIVE"].includes(d.statut) || (d.motif && d.motif.length >= 3), {
    message: "Motif obligatoire pour suspendre ou archiver.",
    path: ["motif"],
  });

const scheduleFields = z.object({
  frequence: z.enum(FREQUENCES),
  joursSemaine: z.array(z.number().int().min(0).max(6)).default([]),
  regleMensuelle: z.enum(["JOUR_FIXE", "DERNIER_JOUR", "DERNIER_JOUR_OUVRE"]).default("JOUR_FIXE"),
  jourDuMois: z.number().int().min(1).max(31).optional(),
  moisReference: z.number().int().min(1).max(12).optional(),
  intervalle: z.number().int().min(1).max(365).optional(),
  uniteIntervalle: z.enum(["JOURS", "SEMAINES", "MOIS"]).optional(),
  dateDebut: isoDate,
  dateFin: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(isoDate.optional()),
  heureDebut: hhmm,
  heureEcheance: hhmm,
  delaiEcheanceJours: z.number().int().min(0).max(60).default(0),
  regleJourNonOuvre: z.enum(["REPORTER", "EXECUTER", "IGNORER"]).default("REPORTER"),
  priorite: z.enum(PRIORITES),
  // Affectation individuelle (responsableId) ou collective (equipeId).
  responsableId: optionalId,
  equipeId: optionalId,
  superviseurId: optionalId,
});

type ScheduleFields = z.output<typeof scheduleFields>;

/** Exactement une personne OU une équipe. */
function refineAssignee(d: { responsableId?: string; equipeId?: string }, ctx: z.RefinementCtx) {
  if (!d.responsableId && !d.equipeId) {
    ctx.addIssue({ code: "custom", message: "Choisissez un responsable ou une équipe.", path: ["responsableId"] });
  }
  if (d.responsableId && d.equipeId) {
    ctx.addIssue({ code: "custom", message: "Choisissez une personne ou une équipe, pas les deux.", path: ["equipeId"] });
  }
}

function refineSchedule(d: ScheduleFields, ctx: z.RefinementCtx) {
  refineAssignee(d, ctx);
  if (d.frequence === "HEBDOMADAIRE" && d.joursSemaine.length === 0) {
    ctx.addIssue({ code: "custom", message: "Choisissez au moins un jour.", path: ["joursSemaine"] });
  }
  if (d.frequence === "PERSONNALISEE" && (!d.intervalle || !d.uniteIntervalle)) {
    ctx.addIssue({ code: "custom", message: "Intervalle et unité requis.", path: ["intervalle"] });
  }
  if (d.dateFin && d.dateFin < d.dateDebut) {
    ctx.addIssue({ code: "custom", message: "La date de fin précède la date de début.", path: ["dateFin"] });
  }
  if (d.delaiEcheanceJours === 0 && d.heureEcheance <= d.heureDebut) {
    ctx.addIssue({
      code: "custom",
      message: "L'échéance doit être après l'heure de début (ou fixez un délai en jours).",
      path: ["heureEcheance"],
    });
  }
  if (d.superviseurId && d.superviseurId === d.responsableId) {
    ctx.addIssue({
      code: "custom",
      message: "Le superviseur doit être différent du responsable : on ne valide pas sa propre activité.",
      path: ["superviseurId"],
    });
  }
}

export const createActivityScheduleSchema = scheduleFields
  .extend({ templateId: z.string().min(1) })
  .superRefine(refineSchedule);
export type CreateActivityScheduleInput = z.input<typeof createActivityScheduleSchema>;

export const updateActivityScheduleSchema = scheduleFields
  .extend({
    scheduleId: z.string().min(1),
    motif: z.string().trim().min(5, "Indiquez le motif de la modification (5 caractères minimum)."),
  })
  .superRefine(refineSchedule);
export type UpdateActivityScheduleInput = z.input<typeof updateActivityScheduleSchema>;

export const activityScheduleActifSchema = z.object({
  scheduleId: z.string().min(1),
  actif: z.boolean(),
  motif: z.string().trim().min(3, "Motif obligatoire."),
});

export const activitySettingsSchema = z
  .object({
    joursOuvres: z.array(z.number().int().min(0).max(6)).min(1, "Au moins un jour ouvré."),
    heureDebutDefaut: hhmm,
    heureEcheanceDefaut: hhmm,
    horizonJours: z.number().int().min(7).max(180),
    delaiValidationHeures: z.number().int().min(1).max(720),
    rappelAvantHeures: z.number().int().min(1).max(168),
    rappelProcheMinutes: z.number().int().min(5).max(720),
    escaladeApresHeures: z.number().int().min(1).max(720),
    synthesesActives: z.boolean(),
  })
  .refine((d) => d.heureEcheanceDefaut > d.heureDebutDefaut, {
    message: "L'échéance par défaut doit suivre l'heure de début.",
    path: ["heureEcheanceDefaut"],
  });
export type ActivitySettingsInput = z.input<typeof activitySettingsSchema>;

// ---------- Phase 2 : checklist, exécution, contrôle ----------

export const TYPES_REPONSE = ["CASE", "TEXTE", "NOMBRE", "DATE", "CHOIX", "OUI_NON", "COMMENTAIRE"] as const;

// Formats de pièce qu'une étape peut exiger (cahier des charges §8). Aucun
// format coché = tous les formats acceptés par le module.
export const FORMATS_PIECE = ["PDF", "IMAGE", "TABLEUR", "WORD", "TEXTE"] as const;

export const checklistStepSchema = z
  .object({
    intitule: z.string().trim().min(2, "Intitulé requis").max(300),
    consigne: optionalText,
    obligatoire: z.boolean(),
    typeReponse: z.enum(TYPES_REPONSE),
    // Une valeur par ligne pour CHOIX.
    choixTexte: z.string().optional(),
    pieceJointeRequise: z.boolean(),
    formatsAutorises: z.array(z.enum(FORMATS_PIECE)).default([]),
    // Objectif mesurable (facultatif) — règles dans src/lib/activities/objectives.ts.
    objectifOperateur: z.enum(["EGAL", "AU_MOINS", "AU_PLUS", "ENTRE"]).nullish(),
    objectifValeur: z.number().finite().nullish(),
    objectifValeur2: z.number().finite().nullish(),
    objectifUnite: z.string().trim().max(20).nullish(),
    objectifReponse: z.string().trim().max(200).nullish(),
    // Chiffre AfriGes repris en pré-remplissage (étapes « Nombre » d'un modèle lié à AfriGes).
    cleAfriges: z.string().trim().max(60).nullish(),
  })
  .transform(({ choixTexte, ...d }) => {
    const choix =
      d.typeReponse === "CHOIX" ? [...new Set((choixTexte ?? "").split("\n").map((c) => c.trim()).filter(Boolean))] : [];
    // Seuls les champs d'objectif utiles au type de réponse sont gardés ; les
    // autres sont remis à null (une modification de type efface l'ancien objectif).
    const numeric = d.typeReponse === "NOMBRE" && !!d.objectifOperateur;
    const answer = (d.typeReponse === "OUI_NON" || d.typeReponse === "CHOIX") && !!d.objectifReponse;
    return {
      ...d,
      choix,
      objectifOperateur: numeric ? d.objectifOperateur! : null,
      objectifValeur: numeric ? (d.objectifValeur ?? null) : null,
      objectifValeur2: numeric && d.objectifOperateur === "ENTRE" ? (d.objectifValeur2 ?? null) : null,
      objectifUnite: numeric && d.objectifUnite ? d.objectifUnite : null,
      objectifReponse: answer ? d.objectifReponse! : null,
      cleAfriges: d.typeReponse === "NOMBRE" && d.cleAfriges ? d.cleAfriges : null,
    };
  })
  .refine((d) => d.typeReponse !== "CHOIX" || d.choix.length >= 2, {
    message: "Indiquez au moins deux choix (un par ligne).",
    path: ["choixTexte"],
  })
  .refine((d) => !d.objectifOperateur || d.objectifValeur !== null, {
    message: "Indiquez la valeur cible.",
    path: ["objectifValeur"],
  })
  .refine((d) => d.objectifOperateur !== "ENTRE" || d.objectifValeur2 !== null, {
    message: "Indiquez la seconde valeur.",
    path: ["objectifValeur2"],
  })
  .refine(
    (d) =>
      !d.objectifReponse ||
      (d.typeReponse === "OUI_NON" ? d.objectifReponse === "OUI" || d.objectifReponse === "NON" : d.choix.includes(d.objectifReponse)),
    { message: "La réponse attendue doit être l'un des choix proposés.", path: ["objectifReponse"] }
  );
export type ChecklistStepInput = z.input<typeof checklistStepSchema>;

export const saveStepSchema = z.object({
  stepId: z.string().min(1),
  fait: z.boolean().optional(),
  valeur: z.string().max(5000).optional(),
  commentaire: z.string().max(5000).optional(),
});
export type SaveStepInput = z.input<typeof saveStepSchema>;

export const addAttachmentSchema = z.object({
  instanceId: z.string().min(1),
  stepId: optionalId,
  nom: z.string().trim().min(1).max(300),
  url: z.string().url(),
  mimeType: z.string().optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
});
export type AddAttachmentInput = z.input<typeof addAttachmentSchema>;

export const submitInstanceSchema = z.object({
  instanceId: z.string().min(1),
  commentaire: optionalText,
});

export const decideInstanceSchema = z
  .object({
    instanceId: z.string().min(1),
    decision: z.enum(["VALIDEE", "A_CORRIGER"]),
    commentaire: optionalText,
    // Commentaires du superviseur par étape.
    commentairesEtapes: z.array(z.object({ stepId: z.string().min(1), commentaire: z.string().max(5000) })).default([]),
  })
  .refine((d) => d.decision !== "A_CORRIGER" || (d.commentaire && d.commentaire.length >= 3), {
    message: "Un commentaire est obligatoire pour demander une correction.",
    path: ["commentaire"],
  });
export type DecideInstanceInput = z.input<typeof decideInstanceSchema>;

export const instanceMotifSchema = z.object({
  instanceId: z.string().min(1),
  motif: z.string().trim().min(3, "Motif obligatoire."),
});

// ---------- Activités ponctuelles (§3.1) ----------

// "AAAA-MM-JJTHH:MM" (champ datetime-local), interprété à l'heure de Lomé.
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, "Date et heure requises");

const punctualTiming = {
  debut: localDateTime,
  echeance: localDateTime,
  priorite: z.enum(PRIORITES),
  responsableId: optionalId,
  equipeId: optionalId,
  superviseurId: optionalId,
};

function refineTiming(
  d: { debut: string; echeance: string; responsableId?: string; equipeId?: string; superviseurId?: string },
  ctx: z.RefinementCtx
) {
  refineAssignee(d, ctx);
  if (d.echeance <= d.debut) {
    ctx.addIssue({ code: "custom", message: "L'échéance doit suivre le début.", path: ["echeance"] });
  }
  if (d.superviseurId && d.superviseurId === d.responsableId) {
    ctx.addIssue({
      code: "custom",
      message: "Le superviseur doit être différent du responsable : on ne valide pas sa propre activité.",
      path: ["superviseurId"],
    });
  }
}

/** Activité ponctuelle : sa fiche et sa seule occurrence, créées ensemble. */
export const punctualActivitySchema = z
  .object({
    intitule: z.string().trim().min(3, "Intitulé trop court").max(200),
    description: optionalText,
    categorie: z.string({ message: "Catégorie requise" }).min(1, "Catégorie requise"),
    departmentId: optionalId,
    livrables: optionalText,
    ...punctualTiming,
  })
  .superRefine(refineTiming);
export type PunctualActivityInput = z.input<typeof punctualActivitySchema>;

/** Occurrence exceptionnelle d'un modèle récurrent (hors programmation). */
export const exceptionalOccurrenceSchema = z
  .object({
    templateId: z.string().min(1),
    motif: z.string().trim().min(3, "Indiquez pourquoi cette occurrence exceptionnelle est nécessaire."),
    ...punctualTiming,
  })
  .superRefine(refineTiming);
export type ExceptionalOccurrenceInput = z.input<typeof exceptionalOccurrenceSchema>;

// ---------- Contrôle : motifs, anomalies, réaffectation (§7, §12) ----------

export const reviewMotifSchema = z
  .object({
    instanceId: z.string().min(1),
    decision: z.enum(["ACCEPTE", "REFUSE", "ROUVRIR"]),
    commentaire: optionalText,
  })
  .refine((d) => d.decision === "ACCEPTE" || (d.commentaire && d.commentaire.length >= 3), {
    message: "Un commentaire est obligatoire pour refuser le motif ou rouvrir l'activité.",
    path: ["commentaire"],
  });
export type ReviewMotifInput = z.input<typeof reviewMotifSchema>;

export const reportAnomalySchema = z.object({
  instanceId: z.string().min(1),
  gravite: z.enum(["MINEURE", "MAJEURE", "CRITIQUE"]),
  description: z.string().trim().min(10, "Décrivez l'anomalie (10 caractères minimum)."),
});
export type ReportAnomalyInput = z.input<typeof reportAnomalySchema>;

export const treatAnomalySchema = z
  .object({
    anomalyId: z.string().min(1),
    statut: z.enum(["EN_TRAITEMENT", "RESOLUE", "CLASSEE"]),
    reponse: optionalText,
  })
  .refine((d) => d.statut === "EN_TRAITEMENT" || (d.reponse && d.reponse.length >= 3), {
    message: "Indiquez la suite donnée (correction apportée ou raison du classement).",
    path: ["reponse"],
  });
export type TreatAnomalyInput = z.input<typeof treatAnomalySchema>;

export const reassignInstanceSchema = z
  .object({
    instanceId: z.string().min(1),
    responsableId: optionalId,
    equipeId: optionalId,
    superviseurId: optionalId,
    motif: z.string().trim().min(3, "Motif obligatoire."),
  })
  .superRefine((d, ctx) => {
    refineAssignee(d, ctx);
    if (d.superviseurId && d.superviseurId === d.responsableId) {
      ctx.addIssue({
        code: "custom",
        message: "Le superviseur doit être différent du responsable : on ne valide pas sa propre activité.",
        path: ["superviseurId"],
      });
    }
  });
export type ReassignInstanceInput = z.input<typeof reassignInstanceSchema>;

// ---------- Catégories (Paramètres) ----------

export const activityCategorySchema = z.object({
  libelle: z.string().trim().min(2, "Libellé trop court").max(80, "Libellé trop long"),
});
export type ActivityCategoryInput = z.input<typeof activityCategorySchema>;

// ---------- Délégation d'auto-validation ----------

export const activityDelegationSchema = z
  .object({
    beneficiaireId: z.string().min(1, "Choisissez le bénéficiaire."),
    portee: z.enum(["MODELE", "DEPARTEMENT"]),
    templateId: optionalId,
    departmentId: optionalId,
    debut: isoDate,
    fin: isoDate,
    motif: z.string().trim().min(5, "Indiquez pourquoi cette délégation est nécessaire."),
  })
  .superRefine((d, ctx) => {
    if (d.portee === "MODELE" && !d.templateId) ctx.addIssue({ code: "custom", message: "Choisissez l'activité.", path: ["templateId"] });
    if (d.portee === "DEPARTEMENT" && !d.departmentId) ctx.addIssue({ code: "custom", message: "Choisissez le département.", path: ["departmentId"] });
    if (d.fin < d.debut) ctx.addIssue({ code: "custom", message: "La fin doit suivre le début.", path: ["fin"] });
    const days = (Date.parse(d.fin) - Date.parse(d.debut)) / 86_400_000;
    if (days > 366) ctx.addIssue({ code: "custom", message: "Une délégation dure au plus un an.", path: ["fin"] });
  });
export type ActivityDelegationInput = z.input<typeof activityDelegationSchema>;

export const revokeDelegationSchema = z.object({
  delegationId: z.string().min(1),
  motif: z.string().trim().min(3, "Motif de révocation requis."),
});
