import Link from "next/link";
import { redirect } from "next/navigation";
import { getAppSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS } from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { cn } from "@/lib/utils";
import { materialTone } from "@/lib/card-tones";

export default async function ConsolidationPaysPage({
  params,
}: {
  params: Promise<{ pays: string }>;
}) {
  const { pays: paysParam } = await params;
  const pays = decodeURIComponent(paysParam);

  const session = await getAppSession();
  if (!session!.user.permissions.includes(PERMISSIONS.ENTITY_VIEW_ALL)) {
    redirect("/dashboard");
  }

  const entities = await prisma.entity.findMany({
    where: { pays },
    include: { _count: { select: { departments: true, children: true } } },
    orderBy: { nom: "asc" },
  });

  return (
    <div className="space-y-6">
      <BackLink href="/consolidation" label="Retour à la consolidation" />
      <div>
        <h1 className="text-2xl font-semibold">{pays}</h1>
        <p className="text-sm text-muted-foreground">
          {entities.length} société(s)/entité(s) rattachée(s) à ce pays.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {entities.map((e, i) => (
          <Link key={e.id} href={`/consolidation/entite/${e.id}`}>
            <Card className={cn("h-full transition-all hover:-translate-y-0.5 hover:brightness-95", materialTone(i))}>
              <CardHeader>
                <CardTitle className="text-base">{e.nom}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  {e._count.departments} département(s) rattaché(s) · {e._count.children} sous-entité(s)
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
        {entities.length === 0 && <p className="text-sm text-muted-foreground">Aucune entité pour ce pays.</p>}
      </div>
    </div>
  );
}
