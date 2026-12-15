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

export const CATEGORIES = [
  "FINANCE",
  "CAISSE",
  "COMMERCIAL",
  "APPROVISIONNEMENT",
  "STOCK",
  "LOGISTIQUE",
  "CREDIT",
  "RH",
  "ADMINISTRATION",
  "MARKETING",
  "DEVELOPPEMENT",
  "RELATION_CLIENT",
  "DIRECTION",
] as const;
export const PRIORITES = ["BASSE", "NORMALE", "ELEVEE", "URGENTE"] as const;
export const FREQUENCES = [
  "QUOTIDIENNE",
  "HEBDOMADAIRE",
  "MENSUELLE",
  "TRIMESTRIELLE",
  "SEMESTRIELLE",
  "ANNUELLE",
  "PERSONNALISEE",
] as const;

export const activityTemplateSchema = z
  .object({
    intitule: z.string().trim().min(3, "Intitulé trop court").max(200),
    description: optionalText,
    categorie: z.enum(CATEGORIES, { message: "Catégorie requise" }),
    departmentId: optionalId,
    prioriteDefaut: z.enum(PRIORITES),
    responsableId: optionalId,
    superviseurId: optionalId,
    livrables: optionalText,
    indicateurs: optionalText,
    circuitValidation: optionalText,
  })
  .refine((d) => !d.responsableId || d.responsableId !== d.superviseurId, {
    message: "Le superviseur doit être différent du responsable d'exécution.",
    path: ["superviseurId"],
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
  responsableId: z.string().min(1, "Responsable requis"),
  superviseurId: optionalId,
});

type ScheduleFields = z.output<typeof scheduleFields>;

function refineSchedule(d: ScheduleFields, ctx: z.RefinementCtx) {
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
  })
  .refine((d) => d.heureEcheanceDefaut > d.heureDebutDefaut, {
    message: "L'échéance par défaut doit suivre l'heure de début.",
    path: ["heureEcheanceDefaut"],
  });
export type ActivitySettingsInput = z.input<typeof activitySettingsSchema>;
