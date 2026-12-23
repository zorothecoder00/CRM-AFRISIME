import { notFound } from "next/navigation";
import Link from "next/link";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { getUserEntityScope, getAllowedDepartmentIds } from "@/lib/entity-scope";
import { Badge } from "@/components/ui/badge";
import { toneForTaskStatus, toneForPriority } from "@/lib/status-tone";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checklist } from "@/components/tasks/checklist";
import { materialTone } from "@/lib/card-tones";
import { SubtasksSection } from "@/components/tasks/subtasks-section";
import { TaskEditButton } from "@/components/tasks/task-edit-button";
import { CommentSection } from "@/components/tasks/comment-section";
import { DependencySection } from "@/components/tasks/dependency-section";
import { DocumentFormDialog } from "@/components/documents/document-form-dialog";
import { DocumentList, type DocumentRow } from "@/components/documents/document-list";
import { documentUploaderName } from "@/lib/document-uploader";
import { ActualTimeForm } from "@/components/tasks/actual-time-form";
import { ValidationActions } from "@/components/tasks/validation-actions";
import { TaskHistory } from "@/components/tasks/task-history";
import { LinkMissionForm } from "@/components/tasks/link-mission-form";
import { IndicatorList, type IndicatorData } from "@/components/objectives/indicator-list";
import { AddTaskIndicatorDialog } from "@/components/tasks/add-task-indicator-dialog";
import { getTagsFor } from "@/lib/tags";
import { EntityTagsEditor } from "@/components/tags/entity-tags-editor";
import { DeleteToTrashButton } from "@/components/trash/delete-to-trash-button";
import { TrashItemActions } from "@/components/trash/trash-item-actions";
import { TaskStatusSelect } from "@/components/tasks/task-status-select";
import { TaskDateChangeRequestDialog } from "@/components/tasks/task-date-change-request-dialog";
import { TaskRescheduleSlotDialog } from "@/components/tasks/task-reschedule-slot-dialog";
import { TaskDateChangeRequestsPanel } from "@/components/tasks/task-date-change-requests-panel";
import { BackLink } from "@/components/ui/back-link";

const STATUS_LABELS: Record<string, string> = {
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  EN_REVISION: "En révision",
  BLOQUEE: "Bloquée",
  TERMINEE: "Terminée",
  ANNULEE: "Annulée",
  REPORTEE: "Reportée",
};

const PRIORITY_LABELS: Record<string, string> = {
  TRES_HAUTE: "Très haute",
  HAUTE: "Haute",
  MOYENNE: "Moyenne",
  BASSE: "Basse",
};

export default async function TaskDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ taskId: string }>;
  /** `from=planning-personnel` — voir a-planifier-task-row.tsx : sans ça, le
   * lien de retour renvoyait toujours vers /taches (liste générale) même en
   * arrivant depuis "à planifier", une navigation déroutante (retour utilisateur).
   * `from=ma-journee` — même problème signalé depuis Ma journée (voir
   * personal-planning-today.tsx) : changer le statut d'une tâche liée à une
   * activité du jour doit ramener sur Ma journée, pas sur /taches. */
  searchParams: Promise<{ from?: string }>;
}) {
  const [{ taskId }, { from }, session] = await Promise.all([params, searchParams, getAppSession()]);

  const [task, departments, allowedDepartmentIds, tags, roles] = await Promise.all([
    prisma.task.findUnique({
      where: { id: taskId },
      include: {
        project: { include: { members: { include: { user: true } } } },
        section: true,
        responsablePrincipal: true,
        assignees: { include: { user: true } },
        checklistItems: { include: { responsable: true }, orderBy: { ordre: "asc" } },
        subTasks: {
          where: { deletedAt: null },
          include: {
            responsablePrincipal: { select: { name: true } },
            assignees: { select: { userId: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        comments: {
          include: { author: true, reactions: { include: { user: true } } },
          orderBy: { createdAt: "asc" },
        },
        documents: {
          include: { uploadedBy: true, uploadedByContact: true, meeting: true, _count: { select: { versions: true } } },
        },
        dependsOn: { include: { dependsOnTask: true } },
        externalContact: true,
        objective: true,
        plan: true,
        courrier: true,
        meetingDecision: { include: { meeting: true } },
        adminRequest: true,
        indicators: { orderBy: { createdAt: "asc" } },
        // Demande utilisateur — une fois planifiée (voir ScheduleTaskDialog),
        // la tâche disparaît de "à planifier" et son créneau (heure, pas
        // seulement la date) n'était visible/ajustable nulle part depuis la
        // fiche tâche (voir TaskCreneauSection).
        personalPlanningEntries: { orderBy: { dateDebut: "asc" }, take: 1, select: { id: true, dateDebut: true, dateFin: true } },
        validationRun: {
          include: {
            workflow: { include: { steps: { orderBy: { ordre: "asc" } } } },
            approvals: { include: { approver: true, step: true } },
          },
        },
      },
    }),
    // Departement destinataire (facultatif) propose a l'ajout d'un document.
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    getUserEntityScope(session!.user.id, session!.user.permissions).then((s) => getAllowedDepartmentIds(s)),
    getTagsFor("Task", taskId),
    prisma.role.findMany({ select: { key: true, label: true } }),
  ]);
  const departmentOptions = departments.map((d) => ({ id: d.id, label: d.name }));

  if (!task) {
    notFound();
  }

  // Isolation multi-entites (cahier des charges V2.2 §22) — voir entity-scope.ts.
  if (allowedDepartmentIds && !allowedDepartmentIds.includes(task.project.departmentId)) {
    notFound();
  }

  const canTag = session!.user.permissions.includes(PERMISSIONS.TASK_UPDATE);
  const canDeleteTask = session!.user.permissions.includes(PERMISSIONS.TASK_DELETE);
  const isResponsable = task.responsablePrincipalId === session!.user.id;
  // Co-responsable (assignee) : meme droit que le responsable principal de
  // changer le statut de la tache qui lui est confiee, sans TASK_UPDATE au
  // niveau du role (voir updateTaskStatus, qui applique la meme regle
  // cote serveur).
  const isAssignee = task.assignees.some((a) => a.userId === session!.user.id);
  const canChangeStatus = canTag || isResponsable || isAssignee;
  // Demande utilisateur : le responsable principal/les assignes ne peuvent
  // pas changer dateDebut/echeance directement (voir updateTask), seulement
  // en faire la demande (TaskDateChangeRequestDialog).
  const isOwner = isResponsable || isAssignee;

  const canAssign = session!.user.permissions.includes(PERMISSIONS.TASK_ASSIGN);
  // Une etape sans libelle (chaine vide saisie dans le circuit) doit
  // retomber sur le libelle du role approbateur, pas s'afficher vide.
  const roleLabels = new Map(roles.map((r) => [r.key as string, r.label]));

  const [otherTasks, historyEntries, externalCandidates, projectMembers, activeUsers, pendingDateChangeRequests] = await Promise.all([
    prisma.task.findMany({
      where: { projectId: task.projectId, id: { not: task.id } },
      select: { id: true, titre: true },
    }),
    prisma.auditLog.findMany({
      where: { entityType: "Task", entityId: task.id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    canAssign
      ? prisma.crmContact.findMany({
          where: { type: { in: ["PARTENAIRE", "PRESTATAIRE", "CONSULTANT"] } },
          orderBy: { nom: "asc" },
          select: { id: true, prenom: true, nom: true, type: true },
        })
      : Promise.resolve([]),
    prisma.projectMember.findMany({
      where: { projectId: task.projectId },
      include: { user: { select: { id: true, name: true } } },
    }),
    canTag ? prisma.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    prisma.taskDateChangeRequest.findMany({
      where: { taskId: task.id, statut: "EN_ATTENTE" },
      include: { requestedBy: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  // Visible/decidable par : le responsable principal (demandes des
  // co-assignes uniquement — pas les siennes) et quiconque a TASK_UPDATE
  // (toutes, y compris celles du responsable principal) — meme regle que
  // decideTaskDateChange cote serveur.
  const decidableDateChangeRequests = pendingDateChangeRequests.filter(
    (r) => canTag || (isResponsable && r.requestedById !== task.responsablePrincipalId)
  );

  // Candidats @mention (src/lib/mentions.ts) : mêmes personnes que celles
  // notifiées côté serveur pour un commentaire — responsable, co-responsables,
  // membres du projet — dédupliquées.
  const mentionCandidates = Array.from(
    new Map(
      [
        { id: task.responsablePrincipalId, name: task.responsablePrincipal.name },
        ...task.assignees.map((a) => ({ id: a.userId, name: a.user.name })),
        ...task.project.members.map((m) => ({ id: m.userId, name: m.user.name })),
      ].map((c) => [c.id, c])
    ).values()
  );

  const userOptions = activeUsers.map((u) => ({ id: u.id, label: u.name }));
  const memberOptions = Array.from(
    new Map(
      [
        { id: task.responsablePrincipal.id, label: task.responsablePrincipal.name },
        ...projectMembers.map((m) => ({ id: m.user.id, label: m.user.name })),
      ].map((o) => [o.id, o])
    ).values()
  );

  const subtaskRows = task.subTasks.map((s) => ({
    id: s.id,
    titre: s.titre,
    description: s.description,
    statut: s.statut,
    priorite: s.priorite,
    responsablePrincipalId: s.responsablePrincipalId,
    responsableNom: s.responsablePrincipal.name,
    assigneeIds: s.assignees.map((a) => a.userId),
    dateDebut: s.dateDebut ? s.dateDebut.toISOString() : null,
    echeance: s.echeance ? s.echeance.toISOString() : null,
    tempsEstimeHeures: s.tempsEstimeHeures ? Number(s.tempsEstimeHeures) : null,
    poidsAvancement: s.poidsAvancement,
  }));

  const checklistRows = task.checklistItems.map((item) => ({
    id: item.id,
    label: item.label,
    isDone: item.isDone,
    responsableId: item.responsableId,
    responsableName: item.responsable?.name ?? null,
    echeance: item.echeance ? item.echeance.toISOString() : null,
  }));

  const indicatorRows: IndicatorData[] = task.indicators.map((i) => ({
    id: i.id,
    nom: i.nom,
    unite: i.unite,
    valeurCible: Number(i.valeurCible),
    valeurActuelle: Number(i.valeurActuelle),
  }));

  const documentRows: DocumentRow[] = task.documents.map((d) => ({
    id: d.id,
    nom: d.nom,
    description: d.description,
    uploadedByName: documentUploaderName(d),
    createdAt: d.createdAt.toISOString(),
    versionCount: d._count.versions,
    taskTitre: null,
    taskId: null,
    meetingTitre: d.meeting?.titre ?? null,
    meetingId: d.meetingId,
    type: d.type,
    statutSignature: d.statutSignature,
    estArchive: d.estArchive,
  }));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <BackLink
          href={
            from === "ma-journee"
              ? "/planning-personnel/ma-journee"
              : from === "planning-personnel"
                ? "/planning-personnel/a-planifier"
                : "/taches"
          }
          label={
            from === "ma-journee"
              ? "Retour à Ma journée"
              : from === "planning-personnel"
                ? "Retour à « À planifier »"
                : "Retour aux tâches"
          }
        />
        {task.deletedAt && (
          <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/5 p-3">
            <p className="text-sm text-destructive">Cette tâche a été supprimée et se trouve dans la corbeille.</p>
            {canDeleteTask && <TrashItemActions entityType="Task" id={task.id} canPurge={false} />}
          </div>
        )}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{task.titre}</h1>
            {canChangeStatus ? (
              <TaskStatusSelect taskId={task.id} statut={task.statut} />
            ) : (
              <Badge variant={toneForTaskStatus(task.statut)}>{STATUS_LABELS[task.statut]}</Badge>
            )}
            <Badge variant={toneForPriority(task.priorite)}>{PRIORITY_LABELS[task.priorite]}</Badge>
            {task.creeParWorkflow && <Badge variant="outline">Créée par workflow</Badge>}
            {canTag && !task.deletedAt && (
              <TaskEditButton
                task={{
                  id: task.id,
                  titre: task.titre,
                  description: task.description,
                  priorite: task.priorite,
                  responsablePrincipalId: task.responsablePrincipalId,
                  dateDebut: task.dateDebut ? task.dateDebut.toISOString() : null,
                  echeance: task.echeance ? task.echeance.toISOString() : null,
                  tempsEstimeHeures: task.tempsEstimeHeures ? Number(task.tempsEstimeHeures) : null,
                }}
                users={userOptions}
                isOwner={isOwner}
              />
            )}
            {canDeleteTask && !task.deletedAt && <DeleteToTrashButton entityType="Task" id={task.id} />}
          </div>
          <Link href={`/projets/${task.projectId}`} className="text-sm text-muted-foreground hover:underline">
            {task.project.nom}
            {task.section ? ` · ${task.section.nom}` : ""}
          </Link>
          <div className="mt-2">
            <EntityTagsEditor entityType="Task" entityId={task.id} initialTags={tags} canManage={canTag} />
          </div>
        </div>

        {task.description && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm">{task.description}</p>
            </CardContent>
          </Card>
        )}

        {/* Demande utilisateur — blocs Checklist / Sous-taches / Details sur
            fond Material, leur contenu restant sur le gris du site
            (encart bg-background ; lignes bordees via materialTone). */}
        <Card className={materialTone(2)}>
          <CardHeader>
            <CardTitle className="text-base">Checklist</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg bg-background p-3">
              <Checklist
                taskId={task.id}
                items={checklistRows}
                members={projectMembers.map((m) => ({ id: m.user.id, name: m.user.name }))}
              />
            </div>
          </CardContent>
        </Card>

        <Card className={materialTone(1)}>
          <CardHeader>
            <CardTitle className="text-base">Sous-tâches</CardTitle>
          </CardHeader>
          <CardContent>
            <SubtasksSection
              parentTaskId={task.id}
              parentDateDebut={task.dateDebut ? task.dateDebut.toISOString() : null}
              parentEcheance={task.echeance ? task.echeance.toISOString() : null}
              parentResponsablePrincipalId={task.responsablePrincipalId}
              subtasks={subtaskRows}
              members={memberOptions}
              canManage={canTag}
              canDelete={canDeleteTask}
              currentUserId={session!.user.id}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">KPI</CardTitle>
            <AddTaskIndicatorDialog taskId={task.id} />
          </CardHeader>
          <CardContent>
            <IndicatorList indicators={indicatorRows} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Commentaires</CardTitle>
          </CardHeader>
          <CardContent>
            <CommentSection
              taskId={task.id}
              currentUserId={session!.user.id}
              candidates={mentionCandidates}
              comments={task.comments.map((c) => ({
                id: c.id,
                content: c.content,
                authorName: c.author.name,
                createdAt: c.createdAt.toISOString(),
                reactions: c.reactions.map((r) => ({
                  emoji: r.emoji,
                  userId: r.userId,
                  userName: r.user.name,
                })),
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Documents liés</CardTitle>
            <DocumentFormDialog projectId={task.projectId} taskId={task.id} departments={departmentOptions} triggerLabel="Lier un document" />
          </CardHeader>
          <CardContent>
            <DocumentList documents={documentRows} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historique des modifications</CardTitle>
          </CardHeader>
          <CardContent>
            <TaskHistory
              entries={historyEntries.map((h) => ({
                id: h.id,
                action: h.action,
                authorName: h.user?.name ?? null,
                createdAt: h.createdAt.toISOString(),
                changes: h.changes,
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        {decidableDateChangeRequests.length > 0 && (
          <TaskDateChangeRequestsPanel
            requests={decidableDateChangeRequests.map((r) => ({
              id: r.id,
              requestedByName: r.requestedBy.name,
              motif: r.motif,
              currentDateDebut: r.currentDateDebut ? r.currentDateDebut.toISOString() : null,
              requestedDateDebut: r.requestedDateDebut ? r.requestedDateDebut.toISOString() : null,
              currentEcheance: r.currentEcheance ? r.currentEcheance.toISOString() : null,
              requestedEcheance: r.requestedEcheance ? r.requestedEcheance.toISOString() : null,
            }))}
          />
        )}
        <Card className={materialTone(0)}>
          <CardHeader>
            <CardTitle className="text-base">Détails</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <div className="space-y-3 rounded-lg bg-background p-3">
              <Info label="Responsable principal" value={task.responsablePrincipal.name} />
              <Info
                label="Co-responsables"
                value={task.assignees.map((a) => a.user.name).join(", ") || "—"}
              />
              <Info
                label="Date de début"
                value={task.dateDebut ? new Date(task.dateDebut).toLocaleDateString("fr-FR") : "—"}
              />
              {task.personalPlanningEntries[0] && (
                <Info
                  label="Créneau"
                  value={`${new Date(task.personalPlanningEntries[0].dateDebut).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} → ${new Date(task.personalPlanningEntries[0].dateFin).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`}
                />
              )}
              <Info
                label="Échéance"
                value={task.echeance ? new Date(task.echeance).toLocaleDateString("fr-FR") : "—"}
              />
              {isOwner && !task.deletedAt && (
                <div className="flex flex-wrap gap-2">
                  <TaskDateChangeRequestDialog
                    taskId={task.id}
                    currentDateDebut={task.dateDebut ? task.dateDebut.toISOString() : null}
                    currentEcheance={task.echeance ? task.echeance.toISOString() : null}
                  />
                  {task.personalPlanningEntries[0] && (
                    <TaskRescheduleSlotDialog
                      taskId={task.id}
                      entryId={task.personalPlanningEntries[0].id}
                      currentDateDebut={task.personalPlanningEntries[0].dateDebut.toISOString()}
                      currentDateFin={task.personalPlanningEntries[0].dateFin.toISOString()}
                    />
                  )}
                </div>
              )}
              <Info
                label="Temps estimé"
                value={task.tempsEstimeHeures ? `${task.tempsEstimeHeures} h` : "—"}
              />
              <div>
                <div className="mb-1 text-xs text-muted-foreground">Temps réel (h)</div>
                <ActualTimeForm
                  taskId={task.id}
                  initialValue={task.tempsReelHeures !== null ? Number(task.tempsReelHeures) : null}
                />
              </div>
              <Info label="Avancement" value={`${task.avancement}%`} />
            </div>
          </CardContent>
        </Card>

        {(task.objective || task.plan || task.courrier || task.meetingDecision || task.adminRequest) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Origine</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {task.objective && (
                <Link href={`/objectifs/${task.objective.id}`} className="block text-primary hover:underline">
                  Objectif : {task.objective.titre}
                </Link>
              )}
              {task.plan && (
                <Link href={`/planification/${task.plan.id}`} className="block text-primary hover:underline">
                  Plan : {task.plan.nom}
                </Link>
              )}
              {task.courrier && (
                <Link href={`/courrier/${task.courrier.id}`} className="block text-primary hover:underline">
                  Courrier : {task.courrier.reference ?? task.courrier.objet}
                </Link>
              )}
              {task.meetingDecision?.meeting && (
                <Link
                  href={`/reunions/${task.meetingDecision.meetingId}`}
                  className="block text-primary hover:underline"
                >
                  Décision de réunion : {task.meetingDecision.meeting.titre}
                </Link>
              )}
              {task.meetingDecision && !task.meetingDecision.meeting && (
                <Link href={`/projets/${task.projectId}`} className="block text-primary hover:underline">
                  Décision de projet
                </Link>
              )}
              {task.adminRequest && (
                <Link href={`/demandes/${task.adminRequest.id}`} className="block text-primary hover:underline">
                  Demande administrative : {task.adminRequest.titre}
                </Link>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Validation</CardTitle>
          </CardHeader>
          <CardContent>
            <ValidationActions
              taskId={task.id}
              statut={task.statut}
              isResponsable={isResponsable}
              hasValidatePermission={session!.user.permissions.includes(PERMISSIONS.TASK_VALIDATE)}
              isCurrentApprover={
                task.validationRun?.statut === "EN_COURS" &&
                task.validationRun.workflow.steps.find(
                  (s) => s.ordre === task.validationRun!.currentOrdre
                )?.approverRole === session!.user.roleKey
              }
              steps={
                task.validationRun?.workflow.steps.map((step) => {
                  const approval = task.validationRun!.approvals.find((a) => a.stepId === step.id);
                  return {
                    ordre: step.ordre,
                    label: step.label || roleLabels.get(step.approverRole) || step.approverRole,
                    statut: approval?.statut ?? "EN_ATTENTE",
                    approverName: approval?.approver?.name ?? null,
                    isCurrent: step.ordre === task.validationRun!.currentOrdre,
                  };
                }) ?? []
              }
            />
          </CardContent>
        </Card>

        {canAssign && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Mission externe</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {task.externalContact ? (
                <p className="text-sm">
                  Déléguée à{" "}
                  <Link href={`/crm/contacts/${task.externalContact.id}`} className="text-primary hover:underline">
                    {task.externalContact.prenom} {task.externalContact.nom}
                  </Link>
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Non déléguée. La déléguer la rend visible dans le portail externe du contact.
                </p>
              )}
              <LinkMissionForm
                taskId={task.id}
                candidates={externalCandidates.map((c) => ({ id: c.id, label: `${c.prenom} ${c.nom}` }))}
                hasMission={!!task.externalContact}
              />
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dépendances</CardTitle>
          </CardHeader>
          <CardContent>
            <DependencySection
              taskId={task.id}
              dependencies={task.dependsOn.map((d) => ({
                id: d.dependsOnTask.id,
                titre: d.dependsOnTask.titre,
                type: d.type,
              }))}
              otherTasks={otherTasks}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}
