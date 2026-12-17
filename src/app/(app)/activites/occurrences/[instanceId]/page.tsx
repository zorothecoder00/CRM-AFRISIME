import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import {
  canCancelInstance,
  canDeclareNotRealized,
  canExecuteInstance,
  canReadAllActivities,
  canReassignInstance,
  canReportAnomaly,
  canReviewInstance,
  isValidationLate,
  teamLabel,
  visibleInstancesWhere,
} from "@/lib/activities/access";
import { ANOMALY_STATUT_LABELS, GRAVITE_LABELS } from "@/lib/activities/status";
import { canDecideAtLevel, canSelfValidate, currentLevel, levelLabel, parseCircuit } from "@/lib/activities/validation-circuit";
import { delegationForInstance } from "@/lib/activities/delegations";
import { LIEN_DONNEES_PERMISSION, loadLinkedData, type LinkedDataSnapshot } from "@/lib/activities/linked-data";
import { LinkedDataPanel, LinkedDataSnapshotView } from "@/components/activities/linked-data-panel";
import { AfrigesPurchaseRequestButton } from "@/components/activities/afriges-purchase-request-button";
import { afrigesChiffreLabel } from "@/lib/activities/afriges-catalog";
import { formatAfrigesValue } from "@/lib/activities/afriges";
import { CreateRequestDialog } from "@/components/activities/create-request-dialog";
import { PERMISSIONS } from "@/lib/permissions";
import {
  MotifReviewPanel,
  ReassignDialog,
  ReportAnomalyDialog,
  TreatAnomalyActions,
} from "@/components/activities/control-dialogs";
import { teamOptions } from "@/lib/activities/teams";
import {
  DISPLAY_STATUS_LABELS,
  DISPLAY_STATUS_TONES,
  PRIORITE_LABELS,
  PRIORITE_TONES,
  describeSchedule,
  displayStatus,
} from "@/lib/activities/status";
import { TYPE_REPONSE_LABELS, formatAnswer, formatsLabel, type TypeReponse } from "@/lib/activities/execution";
import { describeObjective } from "@/lib/activities/objectives";
import { formatCivilDate, formatLomeDateTime } from "@/lib/activities/time";
import { getActivitySettings } from "@/lib/activities/engine";
import { ExecutionPanel, SubmitPanel, type AttachmentRow } from "@/components/activities/execution-panel";
import {
  CancelInstanceButton,
  DecisionPanel,
  NotRealizedButton,
  StartInstanceButton,
} from "@/components/activities/instance-actions";

const JOURNAL_LABELS: Record<string, string> = {
  "activity_instance.punctual_created": "a créé l'activité ponctuelle",
  "activity_instance.exceptional_created": "a ajouté cette occurrence exceptionnelle",
  "activity_instance.started": "a démarré l'activité",
  "activity_instance.claimed": "a pris en charge et démarré l'activité",
  "activity_instance.reassigned": "a réaffecté l'activité",
  "activity_instance.motif_accepted": "a accepté le motif de non-réalisation",
  "activity_instance.motif_refused": "a refusé le motif de non-réalisation",
  "activity_instance.reopened": "a rouvert l'activité",
  "activity_instance.anomaly_reported": "a signalé une anomalie",
  "activity_instance.anomaly_in_progress": "a pris une anomalie en traitement",
  "activity_instance.anomaly_resolved": "a résolu une anomalie",
  "activity_instance.anomaly_dismissed": "a classé une anomalie sans suite",
  "activity_instance.submitted": "a soumis l'activité",
  "activity_instance.validated": "a validé l'activité",
  "activity_instance.correction_requested": "a demandé une correction",
  "activity_instance.not_realized": "a déclaré l'activité non réalisée",
  "activity_instance.cancelled": "a annulé l'occurrence",
  "activity_instance.attachment_added": "a joint une pièce",
  "activity_instance.attachment_removed": "a retiré une pièce",
};

type SubmissionContent = {
  etapes?: { id: string; ordre: number; intitule: string; typeReponse: TypeReponse; fait: boolean; valeur: string | null; commentaire: string | null }[];
  pieces?: { id: string; nom: string }[];
  donneesLiees?: LinkedDataSnapshot;
};

const REQUEST_STATUS_LABELS: Record<string, string> = { EN_ATTENTE: "En attente", APPROUVEE: "Approuvée", REJETEE: "Rejetée" };
const REQUEST_STATUS_TONES: Record<string, "secondary" | "success" | "destructive"> = {
  EN_ATTENTE: "secondary",
  APPROUVEE: "success",
  REJETEE: "destructive",
};

/** Statuts d'une demande d'achat interne AfriGes. */
const DEMANDE_ACHAT_STATUTS: Record<string, string> = {
  SOUMISE: "soumise",
  EN_VALIDATION: "en validation dans AfriGes",
  APPROUVEE: "approuvée",
  REJETEE: "rejetée",
  ANNULEE: "annulée",
  CLOTUREE: "clôturée",
};

export default async function ActivityInstancePage({ params }: { params: Promise<{ instanceId: string }> }) {
  const { instanceId } = await params;
  const session = await getAppSession();
  const user = session!.user;
  const now = new Date();

  const instance = await prisma.activityInstance.findFirst({
    where: { AND: [{ id: instanceId }, visibleInstancesWhere(user)] },
    include: {
      template: {
        include: {
          department: { select: { name: true } },
          categorieRef: { select: { libelle: true } },
          checklist: { orderBy: { ordre: "asc" } },
        },
      },
      schedule: true,
      responsable: { select: { name: true } },
      equipe: { select: { nom: true } },
      superviseur: { select: { name: true } },
      steps: {
        orderBy: { ordre: "asc" },
        include: {
          renseignePar: { select: { name: true } },
          attachments: { include: { uploadedBy: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
        },
      },
      attachments: {
        where: { stepId: null },
        include: { uploadedBy: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      },
      motifDecisionPar: { select: { name: true } },
      demandes: { select: { id: true, titre: true, type: true, statut: true, createdAt: true }, orderBy: { createdAt: "desc" } },
      anomalies: {
        orderBy: { createdAt: "desc" },
        include: { signalePar: { select: { name: true } }, traitePar: { select: { name: true } } },
      },
      submissions: {
        orderBy: { version: "desc" },
        include: {
          soumisPar: { select: { name: true } },
          decisions: {
            orderBy: { niveau: "asc" },
            include: {
              decideur: { select: { name: true } },
              delegation: { select: { accordeePar: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!instance) notFound();

  const [journal, settings] = await Promise.all([
    prisma.auditLog.findMany({
      where: { entityType: "ActivityInstance", entityId: instance.id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    getActivitySettings(),
  ]);

  const t = instance.template;
  // Occurrence confiée à une équipe, pas encore prise en charge : l'utilisateur
  // peut-il la prendre ?
  const unclaimed = instance.responsableId === null && !!instance.equipeId;
  const isTeamMember = unclaimed
    ? !!(await prisma.teamMember.findUnique({
        where: { teamId_userId: { teamId: instance.equipeId!, userId: user.id } },
        select: { id: true },
      }))
    : false;
  const access = {
    responsableId: instance.responsableId,
    superviseurId: instance.superviseurId,
    departmentId: t.departmentId,
    isTeamMember,
  };
  const status = displayStatus(instance, now);
  const canReview = canReviewInstance(user, access) && instance.responsableId !== user.id;
  const canReviewMotif = canReview && instance.statut === "NON_REALISEE" && instance.motifStatut === "EN_ATTENTE";
  const canReassign =
    ["PLANIFIEE", "EN_COURS", "A_CORRIGER"].includes(instance.statut) && canReassignInstance(user, access);
  const [reassignUsers, reassignTeams] = canReassign
    ? await Promise.all([
        prisma.user
          .findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
          .then((us) => us.map((u) => ({ id: u.id, label: u.name }))),
        teamOptions(),
      ])
    : [[], []];
  const isExecutor = canExecuteInstance(user, access);
  const editable = isExecutor && (instance.statut === "EN_COURS" || instance.statut === "A_CORRIGER");
  const canStart = isExecutor && instance.statut === "PLANIFIEE" && instance.debutLe <= now;
  // Circuit de validation : celui du modèle tant que l'occurrence n'est pas
  // démarrée, puis celui copié à son démarrage.
  const circuit = parseCircuit(instance.statut === "PLANIFIEE" ? t.niveauxValidation : instance.niveauxValidation);
  const niveau = Math.min(instance.niveauEnCours, circuit.length);
  const latestDecisions = instance.submissions[0]?.decisions ?? [];
  const canDecideAsValidator =
    instance.statut === "SOUMISE" &&
    canDecideAtLevel(
      user,
      currentLevel(circuit, niveau),
      access,
      latestDecisions.map((d) => d.decideurId)
    );
  // Auto-validation au titre d'une délégation en vigueur (premier niveau seulement).
  const ownDelegation =
    !canDecideAsValidator && instance.statut === "SOUMISE" && niveau === 1 && instance.responsableId === user.id
      ? await delegationForInstance(user.id, { responsableId: instance.responsableId, templateId: t.id, departmentId: t.departmentId }, now)
      : null;
  const selfValidation = canSelfValidate(user, niveau, instance, !!ownDelegation);
  const canDecide = canDecideAsValidator || selfValidation;
  const circuitUserIds = circuit.flatMap((l) => (l.userId ? [l.userId] : []));
  const circuitNames = new Map(
    circuitUserIds.length > 0
      ? (await prisma.user.findMany({ where: { id: { in: circuitUserIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])
      : []
  );
  const open = ["PLANIFIEE", "EN_COURS", "A_CORRIGER"].includes(instance.statut);
  const validationLate = isValidationLate(instance, settings.delaiValidationHeures, now);
  const lastDecision = latestDecisions[latestDecisions.length - 1];

  // Données liées (CRM, demandes, AfriGes) : affichées en direct à qui a accès au module.
  const linkType = t.donneesLiees;
  const linkPermission = linkType === "AUCUNE" ? null : LIEN_DONNEES_PERMISSION[linkType];
  const canSeeLinked = linkType !== "AUCUNE" && (linkPermission === null || user.permissions.includes(linkPermission));
  const linkedData = canSeeLinked
    ? await loadLinkedData(
        linkType,
        {
          instanceId: instance.id,
          templateId: t.id,
          departmentId: t.departmentId,
          responsableId: instance.responsableId,
          echeanceLe: instance.echeanceLe,
          afrigesPointDeVente: t.afrigesPointDeVente,
        },
        now
      )
    : null;
  const canCreateRequest =
    isExecutor &&
    (instance.statut === "EN_COURS" || instance.statut === "A_CORRIGER") &&
    user.permissions.includes(PERMISSIONS.ADMIN_REQUEST_CREATE);
  const canOpenRequests = user.permissions.includes(PERMISSIONS.ADMIN_REQUEST_READ);

  const toRow = (a: { id: string; nom: string; createdAt: Date; uploadedById: string; uploadedBy: { name: string } }): AttachmentRow => ({
    id: a.id,
    nom: a.nom,
    uploadedByName: a.uploadedBy.name,
    createdAt: a.createdAt.toISOString(),
    mine: a.uploadedById === user.id,
  });

  return (
    <div className="space-y-6">
      <BackLink
        href={canDecide ? "/activites/validation" : "/activites/mes-activites"}
        label={canDecide ? "Retour au suivi et validation" : "Retour à mes activités"}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <p className="font-mono text-xs text-muted-foreground">{t.code}</p>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{t.intitule}</h2>
            <Badge variant={DISPLAY_STATUS_TONES[status]}>{DISPLAY_STATUS_LABELS[status]}</Badge>
            <Badge variant={PRIORITE_TONES[instance.priorite]}>{PRIORITE_LABELS[instance.priorite]}</Badge>
            {instance.nature === "PONCTUELLE" && <Badge variant="violet">Ponctuelle</Badge>}
            {validationLate && <Badge variant="warning">Retard de validation</Badge>}
          </div>
          {canReadAllActivities(user) && (
            <Link href={`/activites/bibliotheque/${t.id}`} className="text-sm text-primary hover:underline">
              Voir le modèle et ses programmations
            </Link>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canStart && <StartInstanceButton instanceId={instance.id} claim={unclaimed} />}
          {open && canDeclareNotRealized(user, access) && <NotRealizedButton instanceId={instance.id} />}
          {canReassign && (
            <ReassignDialog
              instanceId={instance.id}
              users={reassignUsers}
              teams={reassignTeams}
              allowTeam={instance.statut !== "A_CORRIGER"}
              initial={{
                responsableId: instance.responsableId ?? "",
                equipeId: instance.responsableId ? "" : (instance.equipeId ?? ""),
                superviseurId: instance.superviseurId ?? "",
              }}
            />
          )}
          {canReportAnomaly(user) && <ReportAnomalyDialog instanceId={instance.id} />}
          {instance.statut !== "VALIDEE" &&
            instance.statut !== "ANNULEE" &&
            instance.statut !== "NON_REALISEE" &&
            canCancelInstance(user, access) && <CancelInstanceButton instanceId={instance.id} />}
        </div>
      </div>

      {instance.statut === "A_CORRIGER" && lastDecision && (
        <div className="rounded-md border border-warning/50 bg-warning/5 p-3 text-sm">
          <p className="font-medium">
            Correction demandée par {lastDecision.decideur.name} le {formatLomeDateTime(lastDecision.decideLe)}
          </p>
          {lastDecision.commentaire && <p className="mt-1 whitespace-pre-wrap">{lastDecision.commentaire}</p>}
        </div>
      )}
      {instance.statut === "NON_REALISEE" && instance.motifNonRealisation && (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p>
            <span className="font-medium">Non réalisée : </span>
            {instance.motifNonRealisation}
          </p>
          <p className="text-muted-foreground">
            {instance.motifStatut === "EN_ATTENTE"
              ? "Motif en attente d'examen par le superviseur."
              : instance.motifStatut === "ACCEPTE"
                ? `Motif accepté${instance.motifDecisionPar ? ` par ${instance.motifDecisionPar.name}` : ""}.`
                : instance.motifStatut === "REFUSE"
                  ? `Motif refusé${instance.motifDecisionPar ? ` par ${instance.motifDecisionPar.name}` : ""} : non-réalisation non justifiée.`
                  : ""}
            {instance.motifDecisionCommentaire && instance.motifStatut !== "EN_ATTENTE" ? ` « ${instance.motifDecisionCommentaire} »` : ""}
          </p>
        </div>
      )}
      {canReviewMotif && (
        <Card className="border-primary/40">
          <CardHeader>
            <CardTitle className="text-base">Examiner le motif de non-réalisation</CardTitle>
          </CardHeader>
          <CardContent>
            <MotifReviewPanel instanceId={instance.id} />
          </CardContent>
        </Card>
      )}
      {instance.statut === "ANNULEE" && instance.motifAnnulation && (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">
          <span className="font-medium">Annulée : </span>
          {instance.motifAnnulation}
        </p>
      )}
      {isExecutor && instance.statut === "PLANIFIEE" && instance.debutLe > now && (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">
          Cette activité s&apos;ouvrira le {formatLomeDateTime(instance.debutLe)}.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {canDecide && (
            <Card className="border-primary/40">
              <CardHeader>
                <CardTitle className="text-base">
                  Contrôle de la soumission
                  {circuit.length > 1 && ` — niveau ${niveau}/${circuit.length} (${levelLabel(currentLevel(circuit, niveau), circuitNames)})`}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DecisionPanel
                  instanceId={instance.id}
                  steps={instance.steps.map((s) => ({ id: s.id, ordre: s.ordre, intitule: s.intitule }))}
                  nextLevelLabel={niveau < circuit.length ? levelLabel(currentLevel(circuit, niveau + 1), circuitNames) : undefined}
                  autoValidation={selfValidation}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Exécution</CardTitle>
            </CardHeader>
            <CardContent>
              {instance.statut === "PLANIFIEE" ? (
                <div className="space-y-2 text-sm">
                  <p className="text-muted-foreground">
                    {canStart
                      ? "Démarrez l'activité pour renseigner la checklist et joindre les preuves."
                      : "L'exécution n'a pas encore commencé."}
                  </p>
                  {t.checklist.length > 0 && (
                    <ol className="list-decimal space-y-0.5 pl-5">
                      {t.checklist.map((c) => (
                        <li key={c.id}>
                          {c.intitule}
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            — {TYPE_REPONSE_LABELS[c.typeReponse]}
                            {c.obligatoire ? ", obligatoire" : ""}
                            {c.pieceJointeRequise ? ", pièce exigée" : ""}
                            {c.formatsAutorises.length > 0 ? ` (${formatsLabel(c.formatsAutorises)})` : ""}
                            {describeObjective(c.typeReponse, c) ? `, objectif ${describeObjective(c.typeReponse, c)}` : ""}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ) : (
                <ExecutionPanel
                  instanceId={instance.id}
                  editable={editable}
                  generalAttachments={instance.attachments.map(toRow)}
                  steps={instance.steps.map((s) => ({
                    id: s.id,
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
                    objectifAtteint: s.objectifAtteint,
                    afriges:
                      s.cleAfriges && linkedData?.valeurs && s.cleAfriges in linkedData.valeurs
                        ? {
                            label: afrigesChiffreLabel(linkType, s.cleAfriges) ?? s.cleAfriges,
                            valeur: linkedData.valeurs[s.cleAfriges],
                          }
                        : null,
                    fait: s.fait,
                    valeur: s.valeur,
                    commentaire: s.commentaire,
                    renseignePar: s.renseignePar?.name ?? null,
                    renseigneLe: s.renseigneLe?.toISOString() ?? null,
                    commentaireSuperviseur: s.commentaireSuperviseur,
                    attachments: s.attachments.map(toRow),
                  }))}
                />
              )}
            </CardContent>
          </Card>

          {editable && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {instance.statut === "A_CORRIGER" ? "Soumettre la version corrigée" : "Soumission"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <SubmitPanel instanceId={instance.id} hasSupervisor={!!instance.superviseurId} />
              </CardContent>
            </Card>
          )}

          {linkType !== "AUCUNE" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Données liées{linkedData ? ` — ${linkedData.titre}` : ""}</CardTitle>
              </CardHeader>
              <CardContent>
                {linkedData ? (
                  <div className="space-y-4">
                    <LinkedDataPanel data={linkedData} />
                    {linkedData.type === "AFRIGES_REAPPRO" && !linkedData.erreur && (
                      linkedData.demandeAchat ? (
                        <p className="rounded-md border px-3 py-2 text-sm">
                          Demande d&apos;achat créée dans AfriGes : <strong>{linkedData.demandeAchat.reference}</strong> (
                          {DEMANDE_ACHAT_STATUTS[linkedData.demandeAchat.statut] ?? linkedData.demandeAchat.statut}).
                        </p>
                      ) : isExecutor && (instance.statut === "EN_COURS" || instance.statut === "A_CORRIGER") && (linkedData.valeurs?.produits_a_commander ?? 0) > 0 ? (
                        <AfrigesPurchaseRequestButton
                          instanceId={instance.id}
                          produits={linkedData.valeurs?.produits_a_commander ?? 0}
                          montant={formatAfrigesValue({ valeur: linkedData.valeurs?.montant_estimatif ?? 0, unite: "FCFA" })}
                        />
                      ) : null
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Ces données viennent d&apos;un module auquel vous n&apos;avez pas accès ; celles enregistrées à chaque soumission
                    restent visibles dans l&apos;historique ci-dessous.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {(instance.demandes.length > 0 || canCreateRequest) && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-base">Demandes liées</CardTitle>
                {canCreateRequest && (
                  <CreateRequestDialog instanceId={instance.id} defaultTitle={`${t.intitule} — ${formatCivilDate(instance.datePrevue)}`} />
                )}
              </CardHeader>
              <CardContent>
                {instance.demandes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucune demande. Une demande d&apos;achat (ou autre) créée ici suit le circuit du module Demandes et reste
                    rattachée à cette activité.
                  </p>
                ) : (
                  <ul className="divide-y rounded-md border text-sm">
                    {instance.demandes.map((d) => (
                      <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        {canOpenRequests || isExecutor ? (
                          <Link href={`/demandes/${d.id}`} className="min-w-0 hover:underline">
                            {d.titre}
                          </Link>
                        ) : (
                          <span className="min-w-0">{d.titre}</span>
                        )}
                        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                          {formatLomeDateTime(d.createdAt)}
                          <Badge variant={REQUEST_STATUS_TONES[d.statut]}>{REQUEST_STATUS_LABELS[d.statut]}</Badge>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}

          {instance.submissions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Soumissions et décisions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {instance.submissions.map((sub) => {
                  const content = sub.contenu as SubmissionContent;
                  return (
                    <details key={sub.id} open={sub === instance.submissions[0]} className="rounded-md border p-3 text-sm">
                      <summary className="cursor-pointer">
                        <span className="font-medium">Version {sub.version}</span> — soumise par {sub.soumisPar.name} le{" "}
                        {formatLomeDateTime(sub.soumisLe)}
                        {!sub.dansLesDelais && <Badge variant="warning" className="ml-2">Après l&apos;échéance</Badge>}
                        {(() => {
                          const last = sub.decisions[sub.decisions.length - 1];
                          if (!last) return null;
                          const complete = last.decision === "A_CORRIGER" || (sub === instance.submissions[0] ? instance.statut === "VALIDEE" : true);
                          return (
                            <Badge variant={last.decision === "A_CORRIGER" ? "warning" : complete ? "success" : "info"} className="ml-2">
                              {last.decision === "A_CORRIGER"
                                ? "Renvoyée en correction"
                                : complete
                                  ? "Validée"
                                  : `Validée au niveau ${last.niveau}, en cours`}
                            </Badge>
                          );
                        })()}
                      </summary>
                      <div className="mt-2 space-y-2">
                        {sub.commentaire && <p className="whitespace-pre-wrap text-muted-foreground">Note : {sub.commentaire}</p>}
                        {content.etapes && content.etapes.length > 0 && (
                          <ul className="space-y-0.5">
                            {content.etapes.map((e) => (
                              <li key={e.id}>
                                {e.ordre}. {e.intitule} : <span className="font-medium">{formatAnswer(e)}</span>
                                {e.commentaire && e.typeReponse !== "COMMENTAIRE" && (
                                  <span className="text-muted-foreground"> — {e.commentaire}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {content.pieces && content.pieces.length > 0 && (
                          <p className="text-muted-foreground">Pièces : {content.pieces.map((p) => p.nom).join(", ")}</p>
                        )}
                        {content.donneesLiees && <LinkedDataSnapshotView snapshot={content.donneesLiees} />}
                        {sub.decisions.map((d) => (
                          <p key={d.id} className="rounded-md bg-muted/60 p-2">
                            {circuit.length > 1 || d.niveau > 1 ? `Niveau ${d.niveau} — ` : ""}
                            {d.decision === "VALIDEE" ? (d.delegation ? "auto-validée" : "validée") : "correction demandée"} par{" "}
                            {d.decideur.name}, le {formatLomeDateTime(d.decideLe)}
                            {d.delegation ? ` (délégation accordée par ${d.delegation.accordeePar.name})` : ""}
                            {d.commentaire ? ` : ${d.commentaire}` : ""}
                          </p>
                        ))}
                      </div>
                    </details>
                  );
                })}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Procédure</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="whitespace-pre-wrap">{t.description || "Aucune procédure renseignée."}</p>
              {t.livrables && (
                <div>
                  <p className="font-medium">Livrables attendus</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">{t.livrables}</p>
                </div>
              )}
              {t.indicateurs && (
                <div>
                  <p className="font-medium">Indicateurs / critères de réussite</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">{t.indicateurs}</p>
                </div>
              )}
              {t.circuitValidation && (
                <div>
                  <p className="font-medium">Règles de contrôle</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">{t.circuitValidation}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Détails</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Info label="Date prévue" value={formatCivilDate(instance.datePrevue, { dateStyle: "full" })} />
              {instance.reportee && <p className="text-xs text-muted-foreground">Reportée au prochain jour ouvré.</p>}
              <Info label="Début" value={formatLomeDateTime(instance.debutLe)} />
              <Info label="Échéance" value={formatLomeDateTime(instance.echeanceLe)} />
              {instance.demarreLe && <Info label="Démarrée le" value={formatLomeDateTime(instance.demarreLe)} />}
              {instance.soumiseLe && <Info label="Dernière soumission" value={formatLomeDateTime(instance.soumiseLe)} />}
              {instance.clotureLe && <Info label="Clôturée le" value={formatLomeDateTime(instance.clotureLe)} />}
              <Info
                label="Responsable"
                value={
                  instance.responsable
                    ? `${instance.responsable.name}${instance.equipe ? ` (${teamLabel(instance.equipe.nom)})` : ""}`
                    : `${instance.equipe ? teamLabel(instance.equipe.nom) : "—"} — pas encore prise en charge`
                }
              />
              <Info label="Superviseur" value={instance.superviseur?.name ?? "— (contrôle par le responsable du département)"} />
              <div>
                <p className="text-xs text-muted-foreground">Circuit de validation</p>
                <ol className="mt-0.5 space-y-0.5">
                  {circuit.map((level, idx) => {
                    const n = idx + 1;
                    const decided = latestDecisions.find((d) => d.niveau === n && d.decision === "VALIDEE");
                    const state =
                      instance.statut === "VALIDEE" || decided
                        ? `validé${decided ? ` par ${decided.decideur.name}` : ""}`
                        : instance.statut === "SOUMISE" && n === niveau
                          ? "en attente"
                          : null;
                    return (
                      <li key={n}>
                        {circuit.length > 1 ? `${n}. ` : ""}
                        {levelLabel(level, circuitNames)}
                        {state && <span className="text-muted-foreground"> — {state}</span>}
                      </li>
                    );
                  })}
                </ol>
              </div>
              <Info label="Catégorie" value={t.categorieRef.libelle} />
              <Info label="Département" value={t.department?.name ?? "—"} />
              {instance.schedule ? (
                <Info label="Programmation" value={describeSchedule(instance.schedule)} />
              ) : (
                <Info label="Type" value={t.nature === "PONCTUELLE" ? "Activité ponctuelle" : "Occurrence exceptionnelle, hors programmation"} />
              )}
              <p className="text-xs text-muted-foreground">Heures affichées à l&apos;heure de Lomé.</p>
            </CardContent>
          </Card>

          {(instance.anomalies.length > 0 || canReportAnomaly(user)) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Anomalies</CardTitle>
              </CardHeader>
              <CardContent>
                {instance.anomalies.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune anomalie signalée.</p>
                ) : (
                  <ul className="space-y-3 text-sm">
                    {instance.anomalies.map((a) => (
                      <li key={a.id} className="space-y-1.5 rounded-md border p-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant={a.gravite === "CRITIQUE" ? "destructive" : a.gravite === "MAJEURE" ? "warning" : "secondary"}>
                            {GRAVITE_LABELS[a.gravite]}
                          </Badge>
                          <Badge variant={a.statut === "RESOLUE" ? "success" : a.statut === "CLASSEE" ? "outline" : "info"}>
                            {ANOMALY_STATUT_LABELS[a.statut]}
                          </Badge>
                        </div>
                        <p className="whitespace-pre-wrap">{a.description}</p>
                        <p className="text-xs text-muted-foreground">
                          Signalée par {a.signalePar.name} le {formatLomeDateTime(a.createdAt)}
                        </p>
                        {a.reponse && (
                          <p className="rounded bg-muted/60 p-2 text-xs">
                            {a.traitePar?.name ?? "Réponse"} : {a.reponse}
                          </p>
                        )}
                        {canReview && a.statut !== "RESOLUE" && a.statut !== "CLASSEE" && (
                          <TreatAnomalyActions anomalyId={a.id} statut={a.statut} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Historique</CardTitle>
            </CardHeader>
            <CardContent>
              {journal.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune action pour le moment.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {journal.map((j) => {
                    const changes = (j.changes ?? {}) as { motif?: string; nom?: string; version?: number };
                    return (
                      <li key={j.id}>
                        <p>
                          <span className="font-medium">{j.user?.name ?? "Système"}</span>{" "}
                          {JOURNAL_LABELS[j.action] ?? j.action}
                          {changes.version ? ` (v${changes.version})` : ""}
                          {changes.nom ? ` : ${changes.nom}` : ""}
                        </p>
                        {changes.motif && <p className="text-xs text-muted-foreground">Motif : {changes.motif}</p>}
                        <p className="text-xs text-muted-foreground">{formatLomeDateTime(j.createdAt)}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p>{value}</p>
    </div>
  );
}
