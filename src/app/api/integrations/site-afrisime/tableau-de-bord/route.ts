import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleSiteAfrisimeValide, proprietaireSiteAfrisime } from "@/lib/site-afrisime-leads";

/**
 * GET /api/integrations/site-afrisime/tableau-de-bord?jours=30
 * Suivi, dans le CRM, des demandes venues du site AfriSime (lecture seule), pour le tableau de
 * bord « Liaisons » du back-office du site. Sécurité : x-api-key = SITE_AFRISIME_CRM_KEY.
 * Contacts « Site web · … » et opportunités de source « Site web » créés sur la période.
 */
export async function GET(request: NextRequest) {
  if (!cleSiteAfrisimeValide(request.headers.get("x-api-key"))) {
    return NextResponse.json({ error: "Clé API invalide" }, { status: 401 });
  }
  const jours = Math.min(365, Math.max(1, Number(request.nextUrl.searchParams.get("jours")) || 30));
  const depuis = new Date(Date.now() - jours * 86_400_000);
  const owner = await proprietaireSiteAfrisime();
  const platformOrganizationId = owner?.organizationId ?? null;

  try {
    const [contacts, parStatut, aTraiter] = await Promise.all([
      prisma.crmContact.count({ where: { platformOrganizationId, source: { startsWith: "Site web" }, createdAt: { gte: depuis } } }),
      prisma.crmOpportunity.groupBy({
        by: ["statut"],
        where: { platformOrganizationId, source: "Site web", createdAt: { gte: depuis } },
        _count: { _all: true },
        _sum: { montantEstime: true },
      }),
      prisma.crmOpportunity.findMany({
        where: { platformOrganizationId, source: "Site web", statut: "NOUVEAU" },
        select: { nom: true, createdAt: true },
        orderBy: { createdAt: "asc" },
        take: 8,
      }),
    ]);
    return NextResponse.json({
      jours,
      contacts,
      opportunites: parStatut.map((s) => ({ statut: s.statut, nombre: s._count._all, montant: Number(s._sum.montantEstime ?? 0) })),
      aTraiter: aTraiter.map((o) => ({ nom: o.nom, depuis: o.createdAt.toISOString() })),
    });
  } catch (error) {
    console.error("GET /api/integrations/site-afrisime/tableau-de-bord", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
