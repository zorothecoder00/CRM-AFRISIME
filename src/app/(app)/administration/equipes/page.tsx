import Link from "next/link";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { AdminTabs } from "@/components/administration/admin-tabs";
import { TeamFormDialog } from "@/components/administration/team-form-dialog";
import { DeleteTeamButton } from "@/components/administration/delete-team-button";
import { TeamMemberManager } from "@/components/administration/team-member-manager";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MessageSquare } from "lucide-react";
import { materialTone } from "@/lib/card-tones";

export default async function EquipesPage() {
  const session = await getAppSession();
  const canManageDepartment = session!.user.permissions.includes(PERMISSIONS.DEPARTMENT_MANAGE);
  const canCreateTeam = session!.user.permissions.includes(PERMISSIONS.TEAM_CREATE);
  const hasAdministrationAccess = session!.user.permissions.includes(PERMISSIONS.ADMINISTRATION_ACCESS);
  if (!canManageDepartment && !canCreateTeam) {
    redirect("/dashboard");
  }

  const [teams, departments, users] = await Promise.all([
    prisma.team.findMany({
      include: { department: true, leader: true, members: { include: { user: true } } },
      orderBy: { nom: "asc" },
    }),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="space-y-6">
      {hasAdministrationAccess && <AdminTabs />}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Équipes</h1>
          <p className="text-sm text-muted-foreground">
            Groupes de travail au sein d&apos;un département — distincts de la hiérarchie
            Direction/Département/Service.
          </p>
        </div>
        <TeamFormDialog
          departments={departments.map((d) => ({ id: d.id, label: d.name }))}
          users={users.map((u) => ({ id: u.id, label: u.name }))}
        />
      </div>

      {teams.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune équipe définie.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {teams.map((t, i) => (
            <Card key={t.id} size="sm" className={materialTone(i)}>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-base">{t.nom}</CardTitle>
                {canManageDepartment && <DeleteTeamButton id={t.id} />}
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="bg-background">
                    {t.department.name}
                  </Badge>
                  {t.leader && <Badge variant="secondary">Responsable : {t.leader.name}</Badge>}
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">Membres ({t.members.length})</div>
                  <TeamMemberManager
                    teamId={t.id}
                    members={t.members.map((m) => ({ id: m.user.id, label: m.user.name }))}
                    availableUsers={users.map((u) => ({ id: u.id, label: u.name }))}
                    selectClassName="bg-background dark:bg-background"
                  />
                </div>
                <Link href={`/administration/equipes/${t.id}`}>
                  <Button variant="outline" size="sm">
                    <MessageSquare className="mr-1 h-4 w-4" />
                    Discussion d&apos;équipe
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
