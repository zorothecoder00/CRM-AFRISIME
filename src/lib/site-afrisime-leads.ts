import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";
import type { CrmContactType, CrmOrganizationType } from "@/generated/prisma/client";

/**
 * Demandes du site public AfriSime (afrisime-site) reçues par le webhook
 * entrant (/api/webhooks/[integrationId], en-tête x-event-type
 * "site.lead.created"). Chaque demande devient de vraies fiches CRM au lieu
 * d'un simple IntegrationEvent journalisé :
 * - contact (retrouvé par téléphone puis e-mail, sinon créé) ;
 * - organisation si une entreprise est indiquée (retrouvée par nom, sinon créée) ;
 * - opportunité pour les demandes commerciales (devis B2B, fournisseur,
 *   partenaire, investisseur), attribuée au créateur de l'intégration ;
 * - interaction « Message » reprenant le besoin et les champs du formulaire.
 * L'anti-doublon (x-event-id = identifiant du lead) est fait en amont par le webhook.
 */

export const SITE_LEAD_EVENT = "site.lead.created";

type SiteLead = {
  id: string;
  type: string;
  source?: string;
  name: string;
  phone?: string;
  email?: string;
  company?: string;
  need?: string;
  details?: Record<string, string>;
  country?: string;
  createdAt?: string;
};

const LABELS: Record<string, string> = {
  b2b: "Devis B2B",
  fournisseur: "Fournisseur",
  partenaire: "Partenaire",
  contact: "Contact",
  newsletter: "Newsletter",
  investisseur: "Investisseur",
  candidature: "Candidature",
  reclamation: "Réclamation",
};

const COUNTRIES: Record<string, string> = { TG: "Togo", BJ: "Bénin", GH: "Ghana" };

/** Type de contact, d'organisation, et opportunité ou non, selon le type de demande. */
const MAPPING: Record<string, { contact: CrmContactType; organization: CrmOrganizationType; opportunity: boolean }> = {
  b2b: { contact: "PROSPECT", organization: "ENTREPRISE", opportunity: true },
  fournisseur: { contact: "FOURNISSEUR", organization: "FOURNISSEUR", opportunity: true },
  partenaire: { contact: "PARTENAIRE", organization: "PARTENAIRE", opportunity: true },
  investisseur: { contact: "INVESTISSEUR", organization: "INVESTISSEUR", opportunity: true },
  candidature: { contact: "CANDIDAT", organization: "AUTRE", opportunity: false },
  contact: { contact: "PROSPECT", organization: "ENTREPRISE", opportunity: false },
  reclamation: { contact: "CLIENT", organization: "ENTREPRISE", opportunity: false },
  newsletter: { contact: "PROSPECT", organization: "ENTREPRISE", opportunity: false },
};

function isSiteLead(value: unknown): value is SiteLead {
  const l = value as SiteLead;
  return !!l && typeof l.id === "string" && typeof l.type === "string" && typeof l.name === "string" && l.name.trim().length > 0;
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const digits = (phone: string) => phone.replace(/\D/g, "");

/** Corps de l'interaction : besoin, champs du formulaire, origine. */
function summary(lead: SiteLead, label: string) {
  const lines = [`${label} reçue depuis le site AfriSime${lead.country ? ` (${COUNTRIES[lead.country] ?? lead.country})` : ""}.`];
  if (lead.need) lines.push("", lead.need.trim());
  const details = Object.entries(lead.details ?? {}).filter(([, v]) => typeof v === "string" && v.trim());
  if (details.length) lines.push("", ...details.map(([k, v]) => `${k} : ${v}`));
  lines.push("", `Référence site : ${lead.id}${lead.source ? ` · page : ${lead.source}` : ""}`);
  return lines.join("\n").slice(0, 8000);
}

export async function importSiteLead(
  integration: { id: string; createdById: string; organizationId: string | null },
  payload: unknown,
): Promise<{ contactId: string; opportunityId: string | null } | null> {
  if (!isSiteLead(payload)) return null;
  const lead = payload;
  const map = MAPPING[lead.type] ?? MAPPING.contact;
  const label = LABELS[lead.type] ?? "Demande";
  const authorId = integration.createdById;
  const platformOrganizationId = integration.organizationId;

  const phone = clean(lead.phone, 40);
  const email = clean(lead.email, 160).toLowerCase();
  const company = clean(lead.company, 160);
  const [prenom, ...rest] = clean(lead.name, 160).split(/\s+/);
  const nom = rest.join(" ") || prenom;

  return prisma.$transaction(async (tx) => {
    // Organisation (si une entreprise est indiquée)
    let organizationId: string | null = null;
    if (company) {
      const existingOrg = await tx.crmOrganization.findFirst({
        where: { nom: { equals: company, mode: "insensitive" }, platformOrganizationId },
        select: { id: true },
      });
      organizationId =
        existingOrg?.id ??
        (
          await tx.crmOrganization.create({
            data: { nom: company, type: map.organization, telephone: phone || null, email: email || null, platformOrganizationId, createdById: authorId },
            select: { id: true },
          })
        ).id;
    }

    // Contact : même téléphone (chiffres seuls) ou même e-mail
    const candidates = phone || email
      ? await tx.crmContact.findMany({
          where: {
            platformOrganizationId,
            OR: [
              ...(email ? [{ email: { equals: email, mode: "insensitive" as const } }] : []),
              // Numéros saisis avec ou sans espaces / indicatif : présélection sur les 4 derniers chiffres.
              ...(digits(phone).length >= 4 ? [{ telephone: { contains: digits(phone).slice(-4) } }] : []),
            ],
          },
          select: { id: true, telephone: true, email: true, organizationId: true },
          take: 200,
        })
      : [];
    const existing =
      (phone && candidates.find((c) => c.telephone && digits(c.telephone).endsWith(digits(phone).slice(-8)))) ||
      (email && candidates.find((c) => c.email?.toLowerCase() === email)) ||
      null;
    const contactId = existing
      ? existing.id
      : (
          await tx.crmContact.create({
            data: {
              prenom,
              nom,
              telephone: phone || null,
              email: email || null,
              type: map.contact,
              source: `Site web · ${label}`,
              segment: lead.country ? COUNTRIES[lead.country] ?? lead.country : null,
              organizationId,
              platformOrganizationId,
              createdById: authorId,
            },
            select: { id: true },
          })
        ).id;
    if (existing && organizationId && !existing.organizationId) {
      await tx.crmContact.update({ where: { id: existing.id }, data: { organizationId } });
    }

    // Opportunité pour les demandes commerciales
    const opportunityId = map.opportunity
      ? (
          await tx.crmOpportunity.create({
            data: {
              nom: `${label} · ${company || clean(lead.name, 120)}`.slice(0, 200),
              contactId,
              organizationId,
              platformOrganizationId,
              source: "Site web",
              notes: lead.need ? clean(lead.need, 4000) : null,
              ownerId: authorId,
              createdById: authorId,
            },
            select: { id: true },
          })
        ).id
      : null;

    await tx.crmInteraction.create({
      data: {
        type: "MESSAGE",
        contenu: summary(lead, label),
        dateInteraction: lead.createdAt && !Number.isNaN(Date.parse(lead.createdAt)) ? new Date(lead.createdAt) : new Date(),
        contactId,
        organizationId,
        opportunityId,
        platformOrganizationId,
        authorId,
      },
    });

    return { contactId, opportunityId };
  });
}

/** Clé du point d'entrée dédié au site (x-api-key = SITE_AFRISIME_CRM_KEY), comparée à temps constant. */
export function cleSiteAfrisimeValide(fournie: string | null) {
  const attendue = process.env.SITE_AFRISIME_CRM_KEY;
  if (!attendue || !fournie) return false;
  const a = Buffer.from(fournie);
  const b = Buffer.from(attendue);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Utilisateur à qui reviennent les demandes du site (SITE_AFRISIME_CRM_OWNER_EMAIL). */
export async function proprietaireSiteAfrisime() {
  const email = process.env.SITE_AFRISIME_CRM_OWNER_EMAIL?.trim();
  if (!email) return null;
  return prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true, organizationId: true } });
}
