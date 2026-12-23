import type { ReactNode } from "react";
import Link from "next/link";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { TaskStatus } from "@/generated/prisma/enums";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/objectives/progress-bar";
import { objectiveProgress } from "@/lib/objective-progress";
import { KpiCard } from "@/components/ui/kpi-card";
import { computeWorkload } from "@/lib/workload";
import { cn } from "@/lib/utils";
import { BRAND_CARD_BG } from "@/lib/card-tones";
import { toneForAdminRequestStatus } from "@/lib/status-tone";
import { generateDailyBriefing } from "@/lib/daily-briefing";
import { DailyBriefingCard } from "@/components/dashboard/daily-briefing-card";
import { computeTop5Actions } from "@/lib/task-priority";
import { TopPriorityActionsCard } from "@/components/dashboard/top-priority-actions-card";
import { TeamActivityList } from "@/components/dashboard/team-activity-list";
import { loadPersonalActivitySummary } from "@/lib/activities/dashboard-summary";

// Ligne cliquable des widgets du dashboard : fond gris du site (bg-background,
// demande utilisateur — pas la teinte du bloc) + effet de survol anime (leger soulevement, halo
// colore). `block` par defaut pour ne pas casser les listes dont le contenu
// s'empile (titre + apercu sur plusieurs lignes) ; combiner avec "flex ..."
// pour les lignes sur une seule ligne (titre + meta a droite).
const ROW_LINK =
  "block rounded-lg border border-transparent bg-background px-3 py-2.5 text-sm ring-1 ring-transparent transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:bg-muted hover:shadow-sm hover:ring-primary/10";

// Meme traitement de surface, sans interaction (evenements/conges : pas de lien).
const STATIC_ROW = "flex justify-between rounded-lg border border-border/60 bg-background px-3 py-2 text-sm";

const ADMIN_REQUEST_STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: "En attente",
  APPROUVEE: "Approuvée",
  REJETEE: "Rejetée",
};

const ACTION_LABELS: Record<string, string> = {
  "task.created": "a créé une tâche",
  "task.status_changed": "a changé le statut d'une tâche",
  "task.comment_added": "a commenté une tâche",
  "task.validation_submitted": "a soumis une tâche pour validation",
  "task.validation_step_approved": "a approuvé une étape de validation",
  "task.validation_step_rejected": "a refusé une étape de validation",
  "project.created": "a créé un projet",
  "section.created": "a créé une phase/lot",
  "document.created": "a ajouté un document",
};

function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

const ACTIVE_STATUSES: TaskStatus[] = [
  TaskStatus.A_FAIRE,
  TaskStatus.EN_COURS,
  TaskStatus.EN_REVISION,
  TaskStatus.BLOQUEE,
];

export default async function DashboardPage() {
  const session = await getAppSession();
  const userId = session!.user.id;

  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const todayKey = now.toISOString().slice(0, 10);
  const weekEnd = endOfDay(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000));

  const mineFilter: Prisma.TaskWhereInput = {
    OR: [{ responsablePrincipalId: userId }, { assignees: { some: { userId } } }],
  };

  const twoWeeksEnd = endOfDay(new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000));

  const [
    briefing,
    topActions,
    activities,
    todayTasks,
    overdueTasks,
    weekTasks,
    myProjects,
    myObjectives,
    myMeetings,
    myEvents,
    myLeaves,
    myNotifications,
    myConversations,
    myDocuments,
    myAdminRequests,
    pendingApprovals,
    workloadUsers,
    workloadTasks,
    workloadLeaves,
    myProjectMemberships,
  ] = await Promise.all([
    generateDailyBriefing(userId),
    computeTop5Actions(userId),
    // Activités récurrentes : rien n'est affiché si la personne n'a rien en cours ni à contrôler.
    loadPersonalActivitySummary({
      id: userId,
      permissions: session!.user.permissions,
      departmentId: session!.user.departmentId,
    }),
    prisma.task.findMany({
      where: {
        ...mineFilter,
        statut: { in: ACTIVE_STATUSES },
        echeance: { gte: todayStart, lte: todayEnd },
      },
      include: { project: { select: { nom: true } } },
      orderBy: { echeance: "asc" },
    }),
    prisma.task.findMany({
      where: {
        ...mineFilter,
        statut: { in: ACTIVE_STATUSES },
        echeance: { lt: todayStart },
      },
      include: { project: { select: { nom: true } } },
      orderBy: { echeance: "asc" },
    }),
    prisma.task.findMany({
      where: {
        ...mineFilter,
        statut: { in: ACTIVE_STATUSES },
        echeance: { gt: todayEnd, lte: weekEnd },
      },
      include: { project: { select: { nom: true } } },
      orderBy: { echeance: "asc" },
    }),
    prisma.project.findMany({
      where: {
        OR: [{ responsableId: userId }, { members: { some: { userId } } }],
      },
      orderBy: { updatedAt: "desc" },
      take: 5,
    }),
    prisma.objective.findMany({
      where: { userId, statut: "EN_COURS" },
      include: { indicators: true },
      orderBy: { dateFin: "asc" },
      take: 5,
    }),
    prisma.meeting.findMany({
      where: {
        OR: [{ createdById: userId }, { participants: { some: { userId } } }],
        dateHeure: { gte: now },
      },
      orderBy: { dateHeure: "asc" },
      take: 5,
    }),
    prisma.event.findMany({
      where: { dateDebut: { gte: now, lte: twoWeeksEnd } },
      orderBy: { dateDebut: "asc" },
      take: 5,
    }),
    prisma.leave.findMany({
      where: { userId, statut: "APPROUVE", dateDebut: { gte: now, lte: twoWeeksEnd } },
      orderBy: { dateDebut: "asc" },
      take: 5,
    }),
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.conversation
      .findMany({
        where: { participants: { some: { userId } } },
        include: {
          messages: { orderBy: { createdAt: "desc" }, take: 1, include: { author: true } },
          participants: { include: { user: true } },
        },
      })
      .then((rows) =>
        rows
          .filter((c) => c.messages.length > 0)
          .sort((a, b) => b.messages[0].createdAt.getTime() - a.messages[0].createdAt.getTime())
          .slice(0, 5)
      ),
    prisma.document.findMany({
      where: { uploadedById: userId, estArchive: false },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.adminRequest.findMany({
      where: { demandeurId: userId },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.taskApproval.findMany({
      where: { statut: "EN_ATTENTE", step: { approverRole: session!.user.roleKey as never }, run: { statut: "EN_COURS" } },
      include: { run: { include: { task: true } }, step: true },
    }),
    // Charge de travail : seule celle de l'utilisateur est affichée ici, inutile
    // de lire les tâches et congés de toute l'organisation.
    prisma.user.findMany({
      where: { id: userId, isActive: true },
      select: { id: true, name: true, capaciteHebdomadaireHeures: true, role: { select: { label: true } } },
    }),
    prisma.task.findMany({
      where: mineFilter,
      select: {
        statut: true,
        tempsEstimeHeures: true,
        tempsReelHeures: true,
        responsablePrincipalId: true,
        createdAt: true,
        updatedAt: true,
        assignees: { select: { userId: true } },
      },
    }),
    prisma.leave.findMany({ where: { userId, statut: "APPROUVE" } }),
    prisma.projectMember.findMany({ where: { userId }, select: { projectId: true } }),
  ]);

  const myPendingApprovals = pendingApprovals.filter((a) => a.step.ordre === a.run.currentOrdre);

  const myWorkload = computeWorkload(
    workloadUsers.map((u) => ({
      id: u.id,
      name: u.name,
      roleLabel: u.role.label,
      capaciteHebdomadaireHeures: Number(u.capaciteHebdomadaireHeures),
    })),
    workloadTasks.map((t) => ({
      statut: t.statut,
      tempsEstimeHeures: t.tempsEstimeHeures !== null ? Number(t.tempsEstimeHeures) : null,
      tempsReelHeures: t.tempsReelHeures !== null ? Number(t.tempsReelHeures) : null,
      responsablePrincipalId: t.responsablePrincipalId,
      assigneeIds: t.assignees.map((a) => a.userId),
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    })),
    workloadLeaves.map((l) => ({
      userId: l.userId,
      dateDebut: l.dateDebut,
      dateFin: l.dateFin,
      statut: l.statut,
    }))
  ).find((w) => w.userId === userId);

  const myProjectIds = myProjectMemberships.map((m) => m.projectId);
  const myTaskIdsForActivity =
    myProjectIds.length > 0
      ? await prisma.task.findMany({ where: { projectId: { in: myProjectIds } }, select: { id: true } })
      : [];
  const teamActivity =
    myTaskIdsForActivity.length > 0
      ? await prisma.auditLog.findMany({
          where: {
            entityType: "Task",
            entityId: { in: myTaskIdsForActivity.map((t) => t.id) },
            NOT: { userId },
          },
          include: { user: true },
          orderBy: { createdAt: "desc" },
          take: 8,
        })
      : [];

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-semibold">Tableau de bord</h1>
        <p className="text-sm text-muted-foreground">
          {now.getHours() >= 18 ? "Bonsoir" : now.getHours() >= 12 ? "Bon après-midi" : "Bonjour"}, {session!.user.name} —{" "}
          {session!.user.roleLabel}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DailyBriefingCard userName={session!.user.name} briefing={briefing} />
        <TopPriorityActionsCard actions={topActions} />
      </div>

      <DashboardSection title="Aujourd'hui">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <TaskWidget
            title="Mes tâches du jour"
            tasks={todayTasks}
            emptyLabel="Aucune tâche aujourd'hui."
            tone="today"
            voirToutHref={`/planning-personnel/mes-taches?jour=${todayKey}`}
          />
          <TaskWidget
            title="Mes tâches en retard"
            tasks={overdueTasks}
            emptyLabel="Aucune tâche en retard."
            tone="overdue"
            voirToutHref="/planning-personnel/mes-taches"
          />
          <TaskWidget
            title="Mes tâches de la semaine"
            tasks={weekTasks}
            emptyLabel="Aucune tâche cette semaine."
            tone="week"
            voirToutHref={`/planning-personnel/mes-taches?semaine=${todayKey}`}
          />
        </div>
      </DashboardSection>

      {activities && (
        <DashboardSection title="Mes activités récurrentes">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <ActivityTile label="À faire" value={activities.aFaire} href="/activites/mes-activites?statut=a-faire" />
            <ActivityTile label="En retard" value={activities.enRetard} href="/activites/mes-activites?statut=en-retard" alert />
            <ActivityTile label="À corriger" value={activities.aCorriger} href="/activites/mes-activites?statut=en-cours" alert />
            <ActivityTile
              label="À contrôler"
              value={activities.aControler}
              href="/activites/validation"
              detail={activities.aControlerEnRetard > 0 ? `dont ${activities.aControlerEnRetard} en retard de validation` : undefined}
              alert={activities.aControlerEnRetard > 0}
            />
          </div>
        </DashboardSection>
      )}

      <DashboardSection title="Mes indicateurs de performance">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <KpiCard
            label="Mon taux d'occupation"
            value={myWorkload ? `${myWorkload.tauxOccupation}%` : "—"}
            className={myWorkload?.enSurcharge ? "bg-destructive/20" : BRAND_CARD_BG.blue}
          />
          <KpiCard
            label="Ma disponibilité restante"
            value={myWorkload ? `${myWorkload.disponibiliteHeures} h` : "—"}
            className={BRAND_CARD_BG.green}
          />
          <KpiCard
            label="Temps moyen de réalisation"
            value={myWorkload?.tempsMoyenRealisationHeures != null ? `${myWorkload.tempsMoyenRealisationHeures} h` : "—"}
            className={BRAND_CARD_BG.gold}
          />
        </div>
      </DashboardSection>

      <DashboardSection title="À traiter">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card className={BRAND_CARD_BG.gold}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Mes validations en attente</CardTitle>
              {myPendingApprovals.length > 0 && <Badge variant="destructive">{myPendingApprovals.length}</Badge>}
            </CardHeader>
            <CardContent>
              {myPendingApprovals.length === 0 ? (
                <p className="text-sm text-muted-foreground">Rien à valider.</p>
              ) : (
                <ul className="space-y-2">
                  {myPendingApprovals.map((a) => (
                    <li key={a.id}>
                      <Link href={`/taches/${a.run.taskId}`} className={ROW_LINK}>
                        {a.run.task.titre}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className={BRAND_CARD_BG.blue}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Mes notifications</CardTitle>
              {myNotifications.some((n) => !n.isRead) && <Badge>Nouveau</Badge>}
            </CardHeader>
            <CardContent>
              {myNotifications.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune notification.</p>
              ) : (
                <ul className="space-y-2">
                  {myNotifications.map((n) => (
                    <li key={n.id}>
                      <Link
                        href={n.lien ?? "/notifications"}
                        className={cn(ROW_LINK, !n.isRead ? "font-medium" : "text-muted-foreground")}
                      >
                        {n.titre}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/notifications" className="mt-2 block text-xs text-primary hover:underline">
                Voir toutes mes notifications
              </Link>
            </CardContent>
          </Card>

          <Card className={BRAND_CARD_BG.green}>
            <CardHeader>
              <CardTitle className="text-base">Mes demandes</CardTitle>
            </CardHeader>
            <CardContent>
              {myAdminRequests.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune demande pour le moment.</p>
              ) : (
                <ul className="space-y-2">
                  {myAdminRequests.map((r) => (
                    <li key={r.id}>
                      <Link href={`/demandes/${r.id}`} className={cn(ROW_LINK, "flex items-center justify-between")}>
                        <span className="font-medium">{r.titre}</span>
                        <Badge variant={toneForAdminRequestStatus(r.statut)}>
                          {ADMIN_REQUEST_STATUS_LABELS[r.statut]}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/demandes" className="mt-2 block text-xs text-primary hover:underline">
                Voir toutes mes demandes
              </Link>
            </CardContent>
          </Card>
        </div>
      </DashboardSection>

      <DashboardSection title="Cette semaine">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className={BRAND_CARD_BG.blue}>
            <CardHeader>
              <CardTitle className="text-base">Mes réunions</CardTitle>
            </CardHeader>
            <CardContent>
              {myMeetings.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune réunion à venir.</p>
              ) : (
                <ul className="space-y-2">
                  {myMeetings.map((m) => (
                    <li key={m.id}>
                      <Link href={`/reunions/${m.id}`} className={cn(ROW_LINK, "flex items-center justify-between")}>
                        <span className="font-medium">{m.titre}</span>
                        <span className="text-xs text-muted-foreground">
                          {m.dateHeure.toLocaleDateString("fr-FR")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/reunions" className="mt-2 block text-xs text-primary hover:underline">
                Voir toutes mes réunions
              </Link>
            </CardContent>
          </Card>

          <Card className={BRAND_CARD_BG.green}>
            <CardHeader>
              <CardTitle className="text-base">Mon calendrier (14 jours)</CardTitle>
            </CardHeader>
            <CardContent>
              {myEvents.length === 0 && myLeaves.length === 0 ? (
                <p className="text-sm text-muted-foreground">Rien de prévu.</p>
              ) : (
                <ul className="space-y-2">
                  {myEvents.map((e) => (
                    <li key={e.id} className={STATIC_ROW}>
                      <span>{e.titre}</span>
                      <span className="text-xs text-muted-foreground">{e.dateDebut.toLocaleDateString("fr-FR")}</span>
                    </li>
                  ))}
                  {myLeaves.map((l) => (
                    <li key={l.id} className={STATIC_ROW}>
                      <span>Congé</span>
                      <span className="text-xs text-muted-foreground">{l.dateDebut.toLocaleDateString("fr-FR")}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/calendrier" className="mt-2 block text-xs text-primary hover:underline">
                Voir le calendrier complet
              </Link>
            </CardContent>
          </Card>
        </div>
      </DashboardSection>

      <DashboardSection title="Équipe & collaboration">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className={BRAND_CARD_BG.gold}>
            <CardHeader>
              <CardTitle className="text-base">Mes messages</CardTitle>
            </CardHeader>
            <CardContent>
              {myConversations.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune conversation.</p>
              ) : (
                <ul className="space-y-2">
                  {myConversations.map((c) => {
                    const other = c.participants.find((p) => p.userId !== userId)?.user.name;
                    const lastMessage = c.messages[0];
                    return (
                      <li key={c.id}>
                        <Link href={`/messages/${c.id}`} className={ROW_LINK}>
                          <div className="font-medium">{c.nom || other || "Conversation"}</div>
                          {lastMessage && (
                            <div className="truncate text-xs text-muted-foreground">
                              {lastMessage.author.name}: {lastMessage.content || "Pièce jointe"}
                            </div>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Link href="/messages" className="mt-2 block text-xs text-primary hover:underline">
                Voir tous mes messages
              </Link>
            </CardContent>
          </Card>

          <Card className={BRAND_CARD_BG.blue}>
            <CardHeader>
              <CardTitle className="text-base">Mes documents récents</CardTitle>
            </CardHeader>
            <CardContent>
              {myDocuments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun document ajouté récemment.</p>
              ) : (
                <ul className="space-y-2">
                  {myDocuments.map((d) => (
                    <li key={d.id}>
                      <Link href={`/documents/${d.id}`} className={ROW_LINK}>
                        {d.nom}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/documents" className="mt-2 block text-xs text-primary hover:underline">
                Voir tous mes documents
              </Link>
            </CardContent>
          </Card>
        </div>
      </DashboardSection>

      <DashboardSection title="Mes projets & objectifs">
        <div className="space-y-4">
          <Card className={BRAND_CARD_BG.blue}>
            <CardHeader>
              <CardTitle className="text-base">Mes projets</CardTitle>
            </CardHeader>
            <CardContent>
              {myProjects.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun projet pour le moment.</p>
              ) : (
                <ul className="space-y-2">
                  {myProjects.map((project) => (
                    <li key={project.id}>
                      <Link
                        href={`/projets/${project.id}`}
                        className={cn(ROW_LINK, "flex items-center justify-between")}
                      >
                        <span className="font-medium">{project.nom}</span>
                        <Badge variant="outline">{project.avancement}%</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/projets" className="mt-2 block text-xs text-primary hover:underline">
                Voir tous mes projets
              </Link>
            </CardContent>
          </Card>

          <Card className={BRAND_CARD_BG.green}>
            <CardHeader>
              <CardTitle className="text-base">Mes objectifs</CardTitle>
            </CardHeader>
            <CardContent>
              {myObjectives.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun objectif en cours.</p>
              ) : (
                <ul className="space-y-3">
                  {myObjectives.map((objective) => {
                    const progress = objectiveProgress(
                      objective.indicators.map((i) => ({
                        valeurActuelle: Number(i.valeurActuelle),
                        valeurCible: Number(i.valeurCible),
                      }))
                    );
                    return (
                      <li key={objective.id}>
                        <Link href={`/objectifs/${objective.id}`} className={ROW_LINK}>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="font-medium">{objective.titre}</span>
                            <span className="text-xs text-muted-foreground">{progress}%</span>
                          </div>
                          <ProgressBar value={progress} />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Link href="/objectifs" className="mt-2 block text-xs text-primary hover:underline">
                Voir tous mes objectifs
              </Link>
            </CardContent>
          </Card>

          <Card className={BRAND_CARD_BG.gold}>
            <CardHeader>
              <CardTitle className="text-base">Activités récentes de l&apos;équipe</CardTitle>
            </CardHeader>
            <CardContent>
              {teamActivity.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune activité récente sur vos projets.</p>
              ) : (
                <TeamActivityList
                  entries={teamActivity.map((entry) => ({
                    id: entry.id,
                    userName: entry.user?.name ?? "Quelqu'un",
                    label: ACTION_LABELS[entry.action] ?? entry.action,
                    createdAt: entry.createdAt.toISOString(),
                  }))}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </DashboardSection>
    </div>
  );
}

/** Compteur cliquable d'activités récurrentes ; en rouge s'il signale un problème non nul. */
function ActivityTile({
  label,
  value,
  href,
  detail,
  alert = false,
}: {
  label: string;
  value: number;
  href: string;
  detail?: string;
  alert?: boolean;
}) {
  const warn = alert && value > 0;
  return (
    <Link href={href} className="block rounded-xl transition-shadow hover:shadow-md">
      <Card className={warn ? "h-full bg-destructive/10" : cn("h-full", BRAND_CARD_BG.green)}>
        <CardContent className="space-y-1 py-4">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className={cn("text-2xl font-semibold tabular-nums", warn && "text-destructive")}>{value}</p>
          {detail && <p className="text-xs text-destructive">{detail}</p>}
        </CardContent>
      </Card>
    </Link>
  );
}

function DashboardSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground/70 uppercase">{title}</h2>
      {children}
    </section>
  );
}

type TaskWithProject = {
  id: string;
  titre: string;
  echeance: Date | null;
  project: { nom: string };
};

const TASK_WIDGET_MAX = 5;

const TASK_WIDGET_TONES = {
  overdue: { bg: "bg-destructive/20", title: "text-destructive" },
  today: { bg: "bg-success/20", title: "text-success" },
  week: { bg: "bg-info/20", title: undefined },
} as const;

function TaskWidget({
  title,
  tasks,
  emptyLabel,
  tone,
  voirToutHref,
}: {
  title: string;
  tasks: TaskWithProject[];
  emptyLabel: string;
  /** Demande utilisateur — fond rouge (en retard), vert (du jour), bleu (semaine). */
  tone: keyof typeof TASK_WIDGET_TONES;
  /** Demande utilisateur — liste limitee a 5, lien "Voir tout" vers la liste complete filtree si plus. */
  voirToutHref: string;
}) {
  const visible = tasks.slice(0, TASK_WIDGET_MAX);
  const { bg, title: titleColor } = TASK_WIDGET_TONES[tone];

  return (
    <Card className={bg}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          <ul className="space-y-2">
            {visible.map((task) => (
              <li key={task.id}>
                <Link href={`/taches/${task.id}`} className={cn(ROW_LINK, "flex flex-col")}>
                  <span className={cn("font-medium", titleColor)}>{task.titre}</span>
                  <span className="text-xs text-muted-foreground">{task.project.nom}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {tasks.length > TASK_WIDGET_MAX && (
          <Link href={voirToutHref} className="block text-xs text-primary hover:underline">
            Voir tout ({tasks.length})
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
