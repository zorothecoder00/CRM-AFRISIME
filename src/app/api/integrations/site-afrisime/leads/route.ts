import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { importSiteLead, SITE_LEAD_EVENT } from "@/lib/site-afrisime-leads";

/**
 * POST /api/integrations/site-afrisime/leads
 * Demandes du site public AfriSime, sans intégration à créer dans l'administration :
 * configuré par variables d'environnement.
 *   SITE_AFRISIME_CRM_KEY          clé partagée (en-tête x-api-key), = CRM_API_TOKEN du site
 *   SITE_AFRISIME_CRM_OWNER_EMAIL  utilisateur à qui reviennent contacts, opportunités et interactions
 * En-têtes : x-api-key, x-event-type (site.lead.created), x-event-id (identifiant du lead).
 * Même traitement que le webhook d'intégration (src/lib/site-afrisime-leads.ts) ; une demande
 * déjà importée (même identifiant) est ignorée, le site pouvant la renvoyer.
 */
function cleValide(fournie: string | null) {
  const attendue = process.env.SITE_AFRISIME_CRM_KEY;
  if (!attendue || !fournie) return false;
  const a = Buffer.from(fournie);
  const b = Buffer.from(attendue);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!cleValide(request.headers.get("x-api-key"))) {
    return NextResponse.json({ error: "Clé API invalide" }, { status: 401 });
  }
  const eventType = request.headers.get("x-event-type") ?? SITE_LEAD_EVENT;
  if (eventType !== SITE_LEAD_EVENT) {
    return NextResponse.json({ error: `Événement non pris en charge : ${eventType}` }, { status: 400 });
  }

  const email = process.env.SITE_AFRISIME_CRM_OWNER_EMAIL?.trim();
  const owner = email
    ? await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true, organizationId: true } })
    : null;
  if (!owner) {
    console.error("[site-afrisime] SITE_AFRISIME_CRM_OWNER_EMAIL absent ou utilisateur introuvable");
    return NextResponse.json({ error: "Destinataire des demandes non configuré" }, { status: 503 });
  }

  const payload = await request.json().catch(() => null);
  const leadId = request.headers.get("x-event-id") || (typeof payload?.id === "string" ? payload.id : "");
  if (!leadId) return NextResponse.json({ error: "Identifiant de la demande manquant" }, { status: 400 });

  // Anti-doublon : l'interaction créée porte « Référence site : <id> ».
  const dejaImportee = await prisma.crmInteraction.findFirst({
    where: { contenu: { contains: `Référence site : ${leadId}` } },
    select: { id: true },
  });
  if (dejaImportee) return NextResponse.json({ received: true, duplicate: true });

  try {
    const resultat = await importSiteLead(
      { id: "site-afrisime", createdById: owner.id, organizationId: owner.organizationId },
      { ...payload, id: leadId },
    );
    if (!resultat) return NextResponse.json({ error: "Demande du site invalide" }, { status: 400 });
    return NextResponse.json({ received: true, ...resultat });
  } catch (error) {
    console.error("[site-afrisime] import d'une demande impossible :", error);
    return NextResponse.json({ error: "Import impossible, réessayez" }, { status: 500 });
  }
}
