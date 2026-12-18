"use server";

import { revalidatePath } from "next/cache";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import {
  addAttachmentSchema,
  checklistStepSchema,
  decideInstanceSchema,
  instanceMotifSchema,
  saveStepSchema,
  submitInstanceSchema,
  type AddAttachmentInput,
  type ChecklistStepInput,
  type DecideInstanceInput,
  type SaveStepInput,
} from "@/lib/validations/activity.schema";
import {
  canCancelInstance,
  canDeclareNotRealized,
  canExecuteInstance,
  assertCanDoActivity,
  type ActivityUser,
} from "@/lib/activities/access";
import {
  formatsLabel,
  invalidValue,
  isAllowedAttachmentMime,
  isMimeAllowedForStep,
  missingForSubmission,
} from "@/lib/activities/execution";
import { isStoredFileUrl } from "@/lib/document-access";
import {
  notifyAutoValidation,
  notifyDecision,
  notifyLevelReached,
  notifyMotifDeclared,
  notifySubmitted,
} from "@/lib/activities/notifications";
import { delegationForInstance } from "@/lib/activities/delegations";
import { evaluateObjective } from "@/lib/activities/objectives";
import { loadLinkedData, toSnapshot, type LinkedDataSnapshot } from "@/lib/activities/linked-data";
import {
  afterValidation,
  canDecideAtLevel,
  canSelfValidate,
  currentLevel,
  expectedValidatorId,
  parseCircuit,
} from "@/lib/activities/validation-circuit";

// Module « Activités récurrentes » — Phase 2 : checklist des modèles,
// exécution (démarrage, réponses, preuves, soumission) et contrôle
// (validation, demande de correction), non-réalisation et annulation.
// Chaque transition est journalisée (AuditLog, entityType ActivityInstance) :
// c'est l'historique affiché sur la fiche de l'occurrence.

async function requireUser(): Promise<ActivityUser> {
  const session = await getServerSession(authOptions);
  if (!session) throw new Error("Non authentifié");
  return {
    id: session.user.id,
    permissions: session.user.permissions,
    departmentId: session.user.departmentId,
  };
}

function revalidateInstance(instanceId: string) {
  revalidatePath(`/activites/occurrences/${instanceId}`);
  revalidatePath("/activites", "layout");
}

async function loadInstance(instanceId: string, userId: string) {
  const instance = await prisma.activityInstance.findUniqueOrThrow({
    where: { id: instanceId },
    include: { template: { select: { id: true, departmentId: true, donneesLiees: true, afrigesPointDeVente: true } } },
  });
  const isTeamMember =
    instance.responsableId === null && instance.equipeId
      ? !!(await prisma.teamMember.findUnique({ where: { teamId_userId: { teamId: instance.equipeId, userId } }, select: { id: true } }))
      : false;
  return {
    ...instance,
    access: {
      responsableId: instance.responsableId,
      superviseurId: instance.superviseurId,
      departmentId: instance.template.departmentId,
      isTeamMember,
    },
  };
}

const EDITABLE = ["EN_COURS", "A_CORRIGER"] as const;

function assertEditable(statut: string) {
  if (!(EDITABLE as readonly string[]).includes(statut)) {
    throw new Error("Cette activité n'est plus modifiable (elle est soumise, validée ou clôturée).");
  }
}

// ---------- Checklist du modèle ----------

async function assertCanManageTemplate(user: ActivityUser, templateId: string) {
  const template = await prisma.activityTemplate.findUniqueOrThrow({
    where: { id: templateId },
    select: { departmentId: true, statut: true },
  });
  assertCanDoActivity(user, "update", template.departmentId);
  if (template.statut === "ARCHIVE") throw new Error("Un modèle archivé ne peut plus être modifié.");
}

/** Objectif d'une étape pour le journal (null s'il n'y en a pas). */
function objectiveAudit(s: {
  objectifOperateur: string | null;
  objectifValeur: number | null;
  objectifValeur2: number | null;
  objectifUnite: string | null;
  objectifReponse: string | null;
}) {
  if (!s.objectifOperateur && !s.objectifReponse) return null;
  return { operateur: s.objectifOperateur, valeur: s.objectifValeur, valeur2: s.objectifValeur2, unite: s.objectifUnite, reponse: s.objectifReponse };
}

export async function addChecklistStep(templateId: string, input: ChecklistStepInput) {
  const user = await requireUser();
  await assertCanManageTemplate(user, templateId);
  const data = checklistStepSchema.parse(input);
  const last = await prisma.activityChecklistStep.findFirst({
    where: { templateId },
    orderBy: { ordre: "desc" },
    select: { ordre: true },
  });
  const step = await prisma.activityChecklistStep.create({
    data: { templateId, ordre: (last?.ordre ?? 0) + 1, ...data },
  });
  await logAudit({
    userId: user.id,
    action: "activity_checklist.step_added",
    entityType: "ActivityTemplate",
    entityId: templateId,
    changes: { intitule: data.intitule, formatsAutorises: data.formatsAutorises, objectif: objectiveAudit(data) },
  });
  revalidatePath(`/activites/bibliotheque/${templateId}`);
  return { id: step.id };
}

export async function updateChecklistStep(stepId: string, input: ChecklistStepInput) {
  const user = await requireUser();
  const existing = await prisma.activityChecklistStep.findUniqueOrThrow({ where: { id: stepId } });
  await assertCanManageTemplate(user, existing.templateId);
  const data = checklistStepSchema.parse(input);
  await prisma.activityChecklistStep.update({ where: { id: stepId }, data });
  await logAudit({
    userId: user.id,
    action: "activity_checklist.step_updated",
    entityType: "ActivityTemplate",
    entityId: existing.templateId,
    changes: {
      avant: { intitule: existing.intitule, formatsAutorises: existing.formatsAutorises, objectif: objectiveAudit(existing) },
      apres: { intitule: data.intitule, formatsAutorises: data.formatsAutorises, objectif: objectiveAudit(data) },
    },
  });
  revalidatePath(`/activites/bibliotheque/${existing.templateId}`);
}

export async function deleteChecklistStep(stepId: string) {
  const user = await requireUser();
  const existing = await prisma.activityChecklistStep.findUniqueOrThrow({ where: { id: stepId } });
  await assertCanManageTemplate(user, existing.templateId);
  await prisma.$transaction(async (tx) => {
    await tx.activityChecklistStep.delete({ where: { id: stepId } });
    // Renumérotation continue 1..n.
    const rest = await tx.activityChecklistStep.findMany({
      where: { templateId: existing.templateId },
      orderBy: { ordre: "asc" },
      select: { id: true },
    });
    for (const [i, s] of rest.entries()) {
      await tx.activityChecklistStep.update({ where: { id: s.id }, data: { ordre: i + 1 } });
    }
  });
  await logAudit({
    userId: user.id,
    action: "activity_checklist.step_deleted",
    entityType: "ActivityTemplate",
    entityId: existing.templateId,
    changes: { intitule: existing.intitule },
  });
  revalidatePath(`/activites/bibliotheque/${existing.templateId}`);
}

export async function moveChecklistStep(stepId: string, direction: "up" | "down") {
  const user = await requireUser();
  const existing = await prisma.activityChecklistStep.findUniqueOrThrow({ where: { id: stepId } });
  await assertCanManageTemplate(user, existing.templateId);
  const neighbour = await prisma.activityChecklistStep.findFirst({
    where: {
      templateId: existing.templateId,
      ordre: direction === "up" ? { lt: existing.ordre } : { gt: existing.ordre },
    },
    orderBy: { ordre: direction === "up" ? "desc" : "asc" },
  });
  if (!neighbour) return;
  await prisma.$transaction([
    prisma.activityChecklistStep.update({ where: { id: existing.id }, data: { ordre: neighbour.ordre } }),
    prisma.activityChecklistStep.update({ where: { id: neighbour.id }, data: { ordre: existing.ordre } }),
  ]);
  revalidatePath(`/activites/bibliotheque/${existing.templateId}`);
}

// ---------- Exécution ----------

/**
 * Prise en charge : copie la checklist du modèle dans l'occurrence et passe
 * « En cours ». Une occurrence confiée à une équipe est attribuée au membre
 * qui la démarre (le premier, si deux membres cliquent en même temps).
 */
export async function startActivityInstance(instanceId: string) {
  const user = await requireUser();
  const instance = await loadInstance(instanceId, user.id);
  if (!canExecuteInstance(user, instance.access)) {
    throw new Error(
      instance.responsableId === null && instance.superviseurId === user.id
        ? "Vous êtes le superviseur de cette activité : un autre membre de l'équipe doit la prendre en charge."
        : "Seul le responsable de l'activité, ou un membre de l'équipe à qui elle est confiée, peut la démarrer."
    );
  }
  const claim = instance.responsableId === null;
  if (instance.statut !== "PLANIFIEE") throw new Error("Cette activité a déjà été démarrée ou clôturée.");
  const now = new Date();
  if (instance.debutLe > now) throw new Error("Cette activité n'est pas encore ouverte.");

  await prisma.$transaction(async (tx) => {
    const [steps, template] = await Promise.all([
      tx.activityChecklistStep.findMany({ where: { templateId: instance.templateId }, orderBy: { ordre: "asc" } }),
      tx.activityTemplate.findUniqueOrThrow({ where: { id: instance.templateId }, select: { niveauxValidation: true } }),
    ]);
    const already = await tx.activityInstanceStep.count({ where: { instanceId } });
    if (already === 0 && steps.length > 0) {
      await tx.activityInstanceStep.createMany({
        data: steps.map((s) => ({
          instanceId,
          ordre: s.ordre,
          intitule: s.intitule,
          consigne: s.consigne,
          obligatoire: s.obligatoire,
          typeReponse: s.typeReponse,
          choix: s.choix,
          pieceJointeRequise: s.pieceJointeRequise,
          formatsAutorises: s.formatsAutorises,
          objectifOperateur: s.objectifOperateur,
          objectifValeur: s.objectifValeur,
          objectifValeur2: s.objectifValeur2,
          objectifUnite: s.objectifUnite,
          objectifReponse: s.objectifReponse,
          cleAfriges: s.cleAfriges,
        })),
      });
    }
    // Garde contre un double démarrage concurrent (et, pour une équipe,
    // contre une double prise en charge).
    const { count } = await tx.activityInstance.updateMany({
      where: { id: instanceId, statut: "PLANIFIEE", ...(claim ? { responsableId: null } : {}) },
      data: {
        statut: "EN_COURS",
        demarreLe: now,
        // Circuit de validation en vigueur au démarrage (comme la checklist).
        niveauxValidation: parseCircuit(template.niveauxValidation),
        ...(claim ? { responsableId: user.id } : {}),
      },
    });
    if (count === 0) throw new Error("Cette activité a déjà été démarrée ou prise en charge par un autre membre.");
  });

  await logAudit({
    userId: user.id,
    action: claim ? "activity_instance.claimed" : "activity_instance.started",
    entityType: "ActivityInstance",
    entityId: instanceId,
  });
  revalidateInstance(instanceId);
}

export async function saveActivityStep(input: SaveStepInput) {
  const user = await requireUser();
  const data = saveStepSchema.parse(input);
  const step = await prisma.activityInstanceStep.findUniqueOrThrow({ where: { id: data.stepId } });
  const instance = await loadInstance(step.instanceId, user.id);
  if (!canExecuteInstance(user, instance.access)) throw new Error("Seul le responsable peut renseigner cette activité.");
  assertEditable(instance.statut);

  const raw = data.valeur?.trim();
  // Virgule décimale acceptée à la saisie, stockée avec un point.
  const valeur = raw ? (step.typeReponse === "NOMBRE" ? raw.replace(",", ".") : raw) : null;
  const error = invalidValue(step, valeur);
  if (error) throw new Error(`Étape ${step.ordre} : ${error}`);

  const newValue = data.valeur === undefined ? step.valeur : valeur;
  await prisma.activityInstanceStep.update({
    where: { id: step.id },
    data: {
      fait: data.fait ?? step.fait,
      valeur: newValue,
      // Indicateur mesurable : objectif atteint ou non, recalculé à chaque enregistrement.
      objectifAtteint: evaluateObjective(step.typeReponse, step, newValue),
      commentaire: data.commentaire === undefined ? step.commentaire : data.commentaire.trim() || null,
      renseigneParId: user.id,
      renseigneLe: new Date(),
    },
  });
  revalidatePath(`/activites/occurrences/${step.instanceId}`);
}

export async function addActivityAttachment(input: AddAttachmentInput) {
  const user = await requireUser();
  const data = addAttachmentSchema.parse(input);
  const instance = await loadInstance(data.instanceId, user.id);
  if (!canExecuteInstance(user, instance.access)) throw new Error("Seul le responsable peut joindre des preuves.");
  assertEditable(instance.statut);
  // L'adresse vient du navigateur : n'accepter que des fichiers réellement
  // déposés dans le stockage de l'application.
  if (!isStoredFileUrl(data.url)) throw new Error("Fichier non reconnu : déposez-le depuis l'application.");
  if (!isAllowedAttachmentMime(data.mimeType)) throw new Error("Format non autorisé (PDF, image, Word, Excel, texte).");
  if (data.stepId) {
    const step = await prisma.activityInstanceStep.findUnique({
      where: { id: data.stepId },
      select: { instanceId: true, formatsAutorises: true },
    });
    if (step?.instanceId !== data.instanceId) throw new Error("Étape inconnue.");
    // Formats imposés par l'étape (cahier des charges §8).
    if (!isMimeAllowedForStep(data.mimeType, step.formatsAutorises)) {
      throw new Error(`Format non accepté pour cette étape : ${formatsLabel(step.formatsAutorises)} attendu.`);
    }
  }

  const attachment = await prisma.activityAttachment.create({
    data: {
      instanceId: data.instanceId,
      stepId: data.stepId,
      nom: data.nom,
      url: data.url,
      mimeType: data.mimeType,
      sizeBytes: data.sizeBytes,
      uploadedById: user.id,
    },
  });
  await logAudit({
    userId: user.id,
    action: "activity_instance.attachment_added",
    entityType: "ActivityInstance",
    entityId: data.instanceId,
    changes: { nom: data.nom },
  });
  revalidatePath(`/activites/occurrences/${data.instanceId}`);
  return { id: attachment.id };
}

export async function removeActivityAttachment(attachmentId: string) {
  const user = await requireUser();
  const attachment = await prisma.activityAttachment.findUniqueOrThrow({ where: { id: attachmentId } });
  const instance = await loadInstance(attachment.instanceId, user.id);
  if (attachment.uploadedById !== user.id) throw new Error("Vous ne pouvez retirer que vos propres pièces.");
  assertEditable(instance.statut);
  // Les pièces déjà incluses dans une soumission restent référencées par son
  // instantané (nom, date) ; le fichier lui-même n'est retiré que de l'occurrence.
  await prisma.activityAttachment.delete({ where: { id: attachmentId } });
  await logAudit({
    userId: user.id,
    action: "activity_instance.attachment_removed",
    entityType: "ActivityInstance",
    entityId: attachment.instanceId,
    changes: { nom: attachment.nom },
  });
  revalidatePath(`/activites/occurrences/${attachment.instanceId}`);
}

export type SubmitResult = { ok: true; version: number } | { ok: false; manquants: string[] };

/**
 * Soumission au superviseur. Les manques (étapes obligatoires, pièces
 * exigées) sont RENVOYÉS, pas levés en exception, pour que le collaborateur
 * voie la liste précise (scénario 7).
 */
export async function submitActivityInstance(input: { instanceId: string; commentaire?: string }): Promise<SubmitResult> {
  const user = await requireUser();
  const data = submitInstanceSchema.parse(input);
  const instance = await loadInstance(data.instanceId, user.id);
  if (!canExecuteInstance(user, instance.access)) throw new Error("Seul le responsable peut soumettre cette activité.");
  assertEditable(instance.statut);

  const [steps, attachments, lastSubmission] = await Promise.all([
    prisma.activityInstanceStep.findMany({ where: { instanceId: instance.id }, orderBy: { ordre: "asc" } }),
    prisma.activityAttachment.findMany({
      where: { instanceId: instance.id },
      select: { id: true, nom: true, stepId: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.activitySubmission.findFirst({ where: { instanceId: instance.id }, orderBy: { version: "desc" }, select: { version: true } }),
  ]);

  const byStep = new Map<string, number>();
  for (const a of attachments) if (a.stepId) byStep.set(a.stepId, (byStep.get(a.stepId) ?? 0) + 1);
  const manquants = missingForSubmission(steps, byStep);
  if (manquants.length > 0) return { ok: false, manquants };

  const now = new Date();
  const version = (lastSubmission?.version ?? 0) + 1;
  // Données liées (CRM, demandes, AfriGes) au moment de la soumission, pour le
  // contrôle ; leur indisponibilité ne bloque jamais la soumission.
  let donneesLiees: LinkedDataSnapshot | null = null;
  let valeursAfriges: Record<string, number> = {};
  try {
    const linked = await loadLinkedData(
      instance.template.donneesLiees,
      {
        instanceId: instance.id,
        templateId: instance.templateId,
        departmentId: instance.template.departmentId,
        responsableId: instance.responsableId,
        echeanceLe: instance.echeanceLe,
        afrigesPointDeVente: instance.template.afrigesPointDeVente,
      },
      now
    );
    donneesLiees = linked ? toSnapshot(linked) : null;
    valeursAfriges = linked?.valeurs ?? {};
  } catch (error) {
    console.error("[activites] données liées non enregistrées", error);
  }
  const submission = await prisma.$transaction(async (tx) => {
    const created = await tx.activitySubmission.create({
      data: {
        instanceId: instance.id,
        version,
        soumisParId: user.id,
        soumisLe: now,
        commentaire: data.commentaire,
        dansLesDelais: now <= instance.echeanceLe,
        contenu: {
          etapes: steps.map((s) => ({
            id: s.id,
            ordre: s.ordre,
            intitule: s.intitule,
            typeReponse: s.typeReponse,
            fait: s.fait,
            valeur: s.valeur,
            commentaire: s.commentaire,
            objectifAtteint: s.objectifAtteint,
            renseigneLe: s.renseigneLe?.toISOString() ?? null,
            ...(s.cleAfriges && s.cleAfriges in valeursAfriges ? { valeurAfriges: valeursAfriges[s.cleAfriges] } : {}),
          })),
          pieces: attachments.map((a) => ({ id: a.id, nom: a.nom, stepId: a.stepId, deposeLe: a.createdAt.toISOString() })),
          ...(donneesLiees ? { donneesLiees } : {}),
        },
      },
    });
    const { count } = await tx.activityInstance.updateMany({
      where: { id: instance.id, statut: { in: [...EDITABLE] } },
      // Chaque soumission (y compris après correction) repart du niveau 1.
      data: {
        statut: "SOUMISE",
        soumiseLe: now,
        niveauEnCours: 1,
        niveauDepuis: now,
        validateurAttenduId: expectedValidatorId(currentLevel(parseCircuit(instance.niveauxValidation), 1)),
      },
    });
    if (count === 0) throw new Error("Cette activité a déjà été soumise.");
    // Chiffre AfriGes du moment, gardé sur chaque étape qui en reprend un (null
    // si AfriGes était injoignable) : sert à montrer l'écart avec la valeur validée.
    for (const s of steps) {
      if (!s.cleAfriges) continue;
      await tx.activityInstanceStep.update({
        where: { id: s.id },
        data: { valeurAfriges: s.cleAfriges in valeursAfriges ? valeursAfriges[s.cleAfriges] : null },
      });
    }
    return created;
  });
  await notifySubmitted(instance.id, submission.id);

  await logAudit({
    userId: user.id,
    action: "activity_instance.submitted",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: { version, dansLesDelais: now <= instance.echeanceLe, commentaire: data.commentaire ?? null },
  });
  revalidateInstance(instance.id);
  return { ok: true, version };
}

/**
 * Décision au niveau en cours du circuit sur la dernière soumission :
 * validation (transmise au niveau suivant, ou définitive au dernier niveau)
 * ou retour à corriger (l'activité revient au collaborateur).
 */
export async function decideActivityInstance(input: DecideInstanceInput) {
  const user = await requireUser();
  const data = decideInstanceSchema.parse(input);
  const instance = await loadInstance(data.instanceId, user.id);
  if (instance.statut !== "SOUMISE") throw new Error("Seule une activité soumise peut être contrôlée.");

  const submission = await prisma.activitySubmission.findFirstOrThrow({
    where: { instanceId: instance.id },
    orderBy: { version: "desc" },
    include: { decisions: { select: { niveau: true, decideurId: true } } },
  });
  const circuit = parseCircuit(instance.niveauxValidation);
  const niveau = Math.min(instance.niveauEnCours, circuit.length);
  const level = currentLevel(circuit, niveau);
  if (submission.decisions.some((d) => d.niveau >= niveau)) {
    throw new Error("Ce niveau a déjà fait l'objet d'une décision, rechargez la page.");
  }
  const priorDeciders = submission.decisions.map((d) => d.decideurId);
  // Auto-validation : seulement avec une délégation en vigueur, au premier
  // niveau, et pour valider (on ne se renvoie pas soi-même en correction).
  let delegationId: string | null = null;
  if (!canDecideAtLevel(user, level, instance.access, priorDeciders)) {
    const own = instance.responsableId === user.id;
    const delegation = own
      ? await delegationForInstance(user.id, {
          responsableId: instance.responsableId,
          templateId: instance.templateId,
          departmentId: instance.template.departmentId,
        })
      : null;
    if (!canSelfValidate(user, niveau, instance, !!delegation)) {
      throw new Error(
        own
          ? delegation
            ? "Votre délégation ne couvre que le premier niveau de validation."
            : "Vous ne pouvez pas valider votre propre activité sans délégation en vigueur."
          : priorDeciders.includes(user.id)
            ? "Vous avez déjà validé un niveau de cette soumission : le niveau suivant revient à une autre personne."
            : "Ce niveau de validation revient à une autre personne."
      );
    }
    if (data.decision !== "VALIDEE") throw new Error("Une délégation permet de valider sa propre activité, pas de se la renvoyer en correction.");
    delegationId = delegation!.id;
  }

  const now = new Date();
  const step = data.decision === "VALIDEE" ? afterValidation(circuit, niveau) : null;
  const decision = await prisma.$transaction(async (tx) => {
    const created = await tx.activityDecision.create({
      data: {
        submissionId: submission.id,
        niveau,
        decision: data.decision,
        commentaire: data.commentaire,
        decideurId: user.id,
        decideLe: now,
        delegationId,
      },
    });
    for (const c of data.commentairesEtapes) {
      await tx.activityInstanceStep.updateMany({
        where: { id: c.stepId, instanceId: instance.id },
        data: { commentaireSuperviseur: c.commentaire.trim() || null },
      });
    }
    const { count } = await tx.activityInstance.updateMany({
      where: { id: instance.id, statut: "SOUMISE", niveauEnCours: instance.niveauEnCours },
      data:
        data.decision === "A_CORRIGER"
          ? { statut: "A_CORRIGER", validateurAttenduId: null }
          : step && !step.final
            ? {
                niveauEnCours: step.next,
                niveauDepuis: now,
                validateurAttenduId: expectedValidatorId(currentLevel(circuit, step.next)),
              }
            : { statut: "VALIDEE", clotureLe: now, validateurAttenduId: null },
    });
    if (count === 0) throw new Error("Cette activité vient d'être modifiée, rechargez la page.");
    return created;
  });

  const transmitted = step && !step.final ? step.next : null;
  await logAudit({
    userId: user.id,
    action:
      data.decision === "A_CORRIGER"
        ? "activity_instance.correction_requested"
        : transmitted
          ? "activity_instance.level_validated"
          : "activity_instance.validated",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: {
      version: submission.version,
      niveau,
      niveaux: circuit.length,
      ...(transmitted ? { transmisAuNiveau: transmitted } : {}),
      ...(delegationId ? { autoValidation: true, delegationId } : {}),
      commentaire: data.commentaire ?? null,
    },
  });
  if (delegationId) await notifyAutoValidation({ instanceId: instance.id, delegationId, decisionId: decision.id });
  if (transmitted) {
    await notifyLevelReached({ instanceId: instance.id, submissionId: submission.id, niveau: transmitted, excludeIds: [...priorDeciders, user.id] });
  } else {
    await notifyDecision({
      instanceId: instance.id,
      submissionId: submission.id,
      decision: data.decision,
      commentaire: data.commentaire,
      decideurId: user.id,
    });
  }
  revalidateInstance(instance.id);
  return { niveau, transmisAuNiveau: transmitted, niveaux: circuit.length };
}

/**
 * Déclarer une occurrence non réalisée (motif obligatoire). Déclarée par le
 * responsable (ou un membre de l'équipe, qui en devient responsable), le
 * motif part en examen auprès du superviseur ; déclarée par un responsable du
 * département (droit « annuler »), il est accepté d'office.
 */
export async function declareActivityNotRealized(input: { instanceId: string; motif: string }) {
  const user = await requireUser();
  const data = instanceMotifSchema.parse(input);
  const instance = await loadInstance(data.instanceId, user.id);
  if (!canDeclareNotRealized(user, instance.access)) throw new Error("Permission refusée.");
  if (!["PLANIFIEE", "EN_COURS", "A_CORRIGER"].includes(instance.statut)) {
    throw new Error("Seule une activité non soumise peut être déclarée non réalisée.");
  }
  const byExecutor = canExecuteInstance(user, instance.access);
  const now = new Date();
  const { count } = await prisma.activityInstance.updateMany({
    where: { id: instance.id, statut: { in: ["PLANIFIEE", "EN_COURS", "A_CORRIGER"] } },
    data: {
      statut: "NON_REALISEE",
      motifNonRealisation: data.motif,
      clotureLe: now,
      ...(byExecutor && instance.responsableId === null ? { responsableId: user.id } : {}),
      ...(byExecutor
        ? { motifStatut: "EN_ATTENTE", motifDecisionParId: null, motifDecisionLe: null, motifDecisionCommentaire: null }
        : { motifStatut: "ACCEPTE", motifDecisionParId: user.id, motifDecisionLe: now, motifDecisionCommentaire: "Déclarée par un responsable." }),
    },
  });
  if (count === 0) throw new Error("Cette activité vient d'être modifiée, rechargez la page.");
  await logAudit({
    userId: user.id,
    action: "activity_instance.not_realized",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: { motif: data.motif, examen: byExecutor ? "en attente" : "accepté d'office" },
  });
  if (byExecutor) await notifyMotifDeclared(instance.id);
  revalidateInstance(instance.id);
}

export async function cancelActivityInstance(input: { instanceId: string; motif: string }) {
  const user = await requireUser();
  const data = instanceMotifSchema.parse(input);
  const instance = await loadInstance(data.instanceId, user.id);
  if (!canCancelInstance(user, instance.access)) throw new Error("Seul un responsable du département peut annuler une activité.");
  if (["VALIDEE", "ANNULEE", "NON_REALISEE"].includes(instance.statut)) {
    throw new Error("Cette activité est déjà clôturée.");
  }
  await prisma.activityInstance.update({
    where: { id: instance.id },
    data: { statut: "ANNULEE", motifAnnulation: data.motif, clotureLe: new Date() },
  });
  await logAudit({
    userId: user.id,
    action: "activity_instance.cancelled",
    entityType: "ActivityInstance",
    entityId: instance.id,
    changes: { motif: data.motif },
  });
  revalidateInstance(instance.id);
}
