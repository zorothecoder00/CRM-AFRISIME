import { addDays, startOfDay, endOfDay } from "date-fns";
import { prisma } from "@/lib/prisma";
import { TaskStatus } from "@/generated/prisma/enums";
import type { NotificationChannel, NotificationNiveau, NotificationType } from "@/generated/prisma/enums";
import { sendEmail } from "@/lib/notifications/email";
import { sendSms } from "@/lib/notifications/sms";
import { sendWhatsApp } from "@/lib/notifications/whatsapp";
import { sendPush } from "@/lib/notifications/push";

const ACTIVE_TASK_STATUSES: TaskStatus[] = [
  TaskStatus.A_FAIRE,
  TaskStatus.EN_COURS,
  TaskStatus.EN_REVISION,
  TaskStatus.BLOQUEE,
];
const DEADLINE_SOON_DAYS = 2;

// Tous les canaux réels — le vrai filtre est déjà `attemptExternalDelivery`
// croisant avec `User.notificationChannelsPreferred` (l'utilisateur choisit
// dans /parametres/notifications). Audit du 2026-09-15 : aucun des ~51
// appelants de createNotification/notifyMany dans toute l'app ne passait
// jamais `channels` explicitement, donc le défaut précédent (INTERNE seul)
// coupait silencieusement PUSH/EMAIL/SMS/MESSAGERIE_EXTERNE pour absolument
// tout événement, quels que soient les canaux activés par l'utilisateur —
// le mécanisme de préférence existait mais n'était jamais atteint.
const ALL_CHANNELS: NotificationChannel[] = ["INTERNE", "EMAIL", "SMS", "PUSH", "MESSAGERIE_EXTERNE"];

// V2.2 §39 — "Notification 2.0" : chaque NotificationType existant (§18)
// est classé dans l'un des 6 niveaux abstraits du cahier des charges, une
// seule fois ici plutôt que sur chacun des ~15 sites d'appel de
// createNotification. Les types absents (ex. futurs ajouts) retombent sur
// INFORMATION par défaut.
const NOTIFICATION_NIVEAU_BY_TYPE: Partial<Record<NotificationType, NotificationNiveau>> = {
  NOUVELLE_TACHE: "INFORMATION",
  MODIFICATION: "INFORMATION",
  COMMENTAIRE: "INFORMATION",
  MENTION: "INFORMATION",
  RELANCE_PLANIFIEE: "RAPPEL",
  ECHEANCE_PROCHE: "RAPPEL",
  RAPPORT_HEBDOMADAIRE: "RAPPEL",
  VALIDATION: "VALIDATION",
  SURCHARGE: "ALERTE",
  CLIENT_SANS_SUIVI: "ALERTE",
  BUDGET_DEPASSE: "ALERTE",
  CONTRAT_EXPIRE: "ALERTE",
  REUNION_INVITATION: "INFORMATION",
  DEMANDE_DISPONIBILITE: "INFORMATION",
  DEMANDE_DISPONIBILITE_DECISION: "VALIDATION",
  DEMANDE_REPORT_ECHEANCE: "INFORMATION",
  DEMANDE_REPORT_ECHEANCE_DECISION: "VALIDATION",
  RETARD: "URGENCE",
  TACHE_CRITIQUE: "URGENCE",
  RAPPEL_ACTIVITE: "RAPPEL",
  ACTIVITE_INVITATION: "INFORMATION",
  DELEGATION_EN_RETARD: "URGENCE",
  ACTIVITE_ATTRIBUEE: "INFORMATION",
  ACTIVITE_RAPPEL: "RAPPEL",
  ACTIVITE_ECHEANCE_PROCHE: "RAPPEL",
  ACTIVITE_RETARD: "URGENCE",
  ACTIVITE_SOUMISE: "VALIDATION",
  ACTIVITE_A_CORRIGER: "ALERTE",
  ACTIVITE_VALIDEE: "INFORMATION",
  ACTIVITE_ESCALADE: "URGENCE",
  ACTIVITE_SYNTHESE: "RAPPEL",
  ACTIVITE_ANOMALIE: "ALERTE",
  ACTIVITE_NON_REALISEE: "VALIDATION",
};

/**
 * Crée une notification de façon idempotente : la contrainte unique
 * (userId, type, entityType, entityId) empêche le doublon si la même
 * action déclenche deux fois le même événement pour la même personne.
 * entityType/entityId sont volontairement obligatoires : Prisma ne permet
 * pas de valeur NULL fiable dans une clé de recherche composite unique.
 *
 * V2.2 §39 : `channels` (par défaut tous les canaux, voir ALL_CHANNELS) est
 * croisé avec les préférences de l'utilisateur (`User.notificationChannelsPreferred`)
 * — seuls les canaux à la fois demandés ET préférés déclenchent une tentative
 * d'envoi externe. EMAIL/SMS/MESSAGERIE_EXTERNE restent journalisés sans
 * envoi réel tant qu'aucun fournisseur n'est configuré ; PUSH fonctionne
 * réellement dès qu'un navigateur est abonné. Un appelant ne passe
 * `channels` explicitement que pour RESTREINDRE ce défaut (ex. un type
 * purement interne qui ne devrait jamais sonner un téléphone).
 */
export async function createNotification(params: {
  userId: string;
  type: NotificationType;
  titre: string;
  lien?: string;
  entityType: string;
  entityId: string;
  channels?: NotificationChannel[];
}) {
  const { userId, type, titre, lien, entityType, entityId } = params;
  const channels = params.channels ?? ALL_CHANNELS;
  const niveau: NotificationNiveau = NOTIFICATION_NIVEAU_BY_TYPE[type] ?? "INFORMATION";

  await prisma.notification.upsert({
    where: {
      userId_type_entityType_entityId: { userId, type, entityType, entityId },
    },
    update: {},
    create: { userId, type, titre, lien, entityType, entityId, channels, niveau },
  });

  const externalChannels = channels.filter((c) => c !== "INTERNE");
  if (externalChannels.length > 0) {
    await attemptExternalDelivery(userId, externalChannels, titre, lien);
  }
}

/**
 * Tentative d'envoi externe (V2.2 §39), croisée avec les préférences de
 * l'utilisateur : seuls les canaux à la fois demandés par l'appelant ET
 * choisis dans User.notificationChannelsPreferred sont tentés. Chaque canal
 * échoue indépendamment (un fournisseur mal configuré ou en erreur ne doit
 * pas bloquer les autres) ; le résultat (envoyé ou raison de l'échec) est
 * toujours journalisé dans AuditLog pour diagnostic. EMAIL/SMS/
 * MESSAGERIE_EXTERNE restent des no-op silencieux tant qu'aucun fournisseur
 * n'est configuré (ENABLED=false ou clés absentes, voir src/lib/notifications/*) ;
 * PUSH fonctionne dès qu'un navigateur est abonné (aucun compte tiers requis).
 */
async function attemptExternalDelivery(
  userId: string,
  requestedChannels: NotificationChannel[],
  titre: string,
  lien?: string
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, phone: true, notificationChannelsPreferred: true },
  });
  if (!user) return;

  const matched = requestedChannels.filter((c) => user.notificationChannelsPreferred.includes(c));
  if (matched.length === 0) return;

  const results = await Promise.all(
    matched.map(async (channel) => {
      try {
        switch (channel) {
          case "EMAIL":
            return { channel, ...(await sendEmail({ to: user.email, subject: titre, html: `<p>${titre}</p>` })) };
          case "SMS":
            if (!user.phone) return { channel, sent: false, reason: "Aucun numéro de téléphone enregistré." };
            return { channel, ...(await sendSms({ to: user.phone, message: titre })) };
          case "MESSAGERIE_EXTERNE":
            if (!user.phone) return { channel, sent: false, reason: "Aucun numéro de téléphone enregistré." };
            return { channel, ...(await sendWhatsApp({ to: user.phone, message: titre })) };
          case "PUSH":
            return { channel, ...(await sendPush({ userId, title: titre, url: lien })) };
          default:
            return { channel, sent: false, reason: "Canal inconnu." };
        }
      } catch (err) {
        return { channel, sent: false, reason: err instanceof Error ? err.message : "Erreur inconnue." };
      }
    })
  );

  await prisma.auditLog.create({
    data: {
      userId,
      action: "notification.external_delivery_attempted",
      entityType: "Notification",
      entityId: userId,
      changes: { titre, results },
    },
  });
}

/** Notifie plusieurs destinataires, en excluant l'auteur de l'action. */
export async function notifyMany(
  userIds: string[],
  excludeUserId: string,
  params: Omit<Parameters<typeof createNotification>[0], "userId">
) {
  const targets = Array.from(new Set(userIds)).filter((id) => id !== excludeUserId);
  await Promise.all(targets.map((userId) => createNotification({ ...params, userId })));
}

/**
 * Génère à la volée les notifications « échéance proche » / « retard »
 * (cahier des charges §18) pour les tâches actives de l'utilisateur.
 * Pas de tâche planifiée réelle dans ce MVP : le calcul se déclenche à la
 * visite des pages Notifications/Tableau de bord ; la déduplication par
 * contrainte unique évite de spammer à chaque visite.
 */
export async function generateDeadlineNotifications(userId: string, today: Date = new Date()) {
  const soon = new Date(today.getTime() + DEADLINE_SOON_DAYS * 24 * 60 * 60 * 1000);

  const tasks = await prisma.task.findMany({
    where: {
      OR: [{ responsablePrincipalId: userId }, { assignees: { some: { userId } } }],
      statut: { in: ACTIVE_TASK_STATUSES },
      echeance: { not: null, lte: soon },
    },
    select: {
      id: true,
      titre: true,
      echeance: true,
      // §26 (Module Planning personnel) — une tache issue d'une decision de
      // reunion (delegation) notifie aussi le delegant, pas seulement le
      // responsable, quand elle est en retard.
      meetingDecision: { select: { meeting: { select: { createdById: true } } } },
    },
  });

  await Promise.all(
    tasks.map(async (task) => {
      const isOverdue = task.echeance! < today;
      await createNotification({
        userId,
        type: isOverdue ? "RETARD" : "ECHEANCE_PROCHE",
        titre: isOverdue
          ? `Tâche en retard : ${task.titre}`
          : `Échéance proche : ${task.titre}`,
        lien: `/taches/${task.id}`,
        entityType: "Task",
        entityId: task.id,
      });

      const delegantId = task.meetingDecision?.meeting?.createdById;
      if (isOverdue && delegantId && delegantId !== userId) {
        await createNotification({
          userId: delegantId,
          type: "DELEGATION_EN_RETARD",
          titre: `Tâche déléguée en retard : ${task.titre}`,
          lien: `/taches/${task.id}`,
          entityType: "Task",
          entityId: task.id,
        });
      }
    })
  );
}

/**
 * Rappels proactifs des activités du Planning personnel (cahier des charges
 * "Module Planning personnel" §7/§9, champ `rappel`) — même granularité
 * quotidienne que generateDeadlineNotifications (pas de cron minute par
 * minute) : LE_JOUR_MEME couvre les activités du jour, VEILLE celles de
 * demain. Idempotent via la contrainte unique de createNotification.
 */
export async function generatePlanningReminders(userId: string, today: Date = new Date()) {
  const todayStart = startOfDay(today);
  const todayEnd = endOfDay(today);
  const tomorrowStart = startOfDay(addDays(today, 1));
  const tomorrowEnd = endOfDay(addDays(today, 1));

  const entries = await prisma.personalPlanningEntry.findMany({
    where: {
      userId,
      statut: { notIn: ["TERMINEE", "ANNULEE"] },
      OR: [
        { rappels: { has: "LE_JOUR_MEME" }, dateDebut: { gte: todayStart, lte: todayEnd } },
        { rappels: { has: "VEILLE" }, dateDebut: { gte: tomorrowStart, lte: tomorrowEnd } },
        { rappels: { has: "PERSONNALISE" }, rappelPersonnaliseDate: { gte: todayStart, lte: todayEnd } },
      ],
    },
    select: { id: true, titre: true, dateDebut: true },
  });

  await Promise.all(
    entries.map((entry) =>
      createNotification({
        userId,
        type: "RAPPEL_ACTIVITE",
        titre: `Rappel : ${entry.titre} à ${entry.dateDebut.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`,
        lien: "/planning-personnel",
        entityType: "PersonalPlanningEntry",
        entityId: entry.id,
      })
    )
  );
}
