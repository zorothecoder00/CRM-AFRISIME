// Règles d'exécution d'une occurrence (Phase 2), sans base de données :
// - validation d'une réponse selon le type d'étape ;
// - éléments manquants qui bloquent la soumission (étapes obligatoires non
//   renseignées, pièces jointes exigées absentes).

export type TypeReponse = "CASE" | "TEXTE" | "NOMBRE" | "DATE" | "CHOIX" | "OUI_NON" | "COMMENTAIRE";

export type StepState = {
  id: string;
  ordre: number;
  intitule: string;
  obligatoire: boolean;
  typeReponse: TypeReponse;
  choix: string[];
  pieceJointeRequise: boolean;
  fait: boolean;
  valeur: string | null;
};

export const TYPE_REPONSE_LABELS: Record<TypeReponse, string> = {
  CASE: "Case à cocher",
  TEXTE: "Texte",
  NOMBRE: "Nombre",
  DATE: "Date",
  CHOIX: "Choix prédéfini",
  OUI_NON: "Oui / non",
  COMMENTAIRE: "Commentaire",
};

/** Message d'erreur si la valeur n'est pas acceptable pour ce type, sinon null. */
export function invalidValue(step: Pick<StepState, "typeReponse" | "choix">, valeur: string | null | undefined): string | null {
  const v = valeur?.trim();
  if (!v) return null; // une valeur vide est permise à l'enregistrement (brouillon)
  switch (step.typeReponse) {
    case "NOMBRE":
      return Number.isFinite(Number(v.replace(",", "."))) ? null : "Nombre attendu.";
    case "DATE":
      return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? null : "Date attendue (AAAA-MM-JJ).";
    case "CHOIX":
      return step.choix.includes(v) ? null : "Choisissez une valeur proposée.";
    case "OUI_NON":
      return v === "OUI" || v === "NON" ? null : "Réponse oui ou non attendue.";
    default:
      return null;
  }
}

/** L'étape est-elle renseignée (indépendamment des pièces jointes) ? */
export function isStepAnswered(step: StepState): boolean {
  if (step.typeReponse === "CASE") return step.fait;
  const v = step.valeur?.trim();
  return !!v && invalidValue(step, v) === null;
}

/**
 * Éléments qui empêchent la soumission (liste vide = soumission possible).
 * attachmentsByStep : nombre de pièces jointes rattachées à chaque étape.
 */
export function missingForSubmission(steps: StepState[], attachmentsByStep: Map<string, number>): string[] {
  const missing: string[] = [];
  for (const step of [...steps].sort((a, b) => a.ordre - b.ordre)) {
    if (step.obligatoire && !isStepAnswered(step)) {
      missing.push(`Étape ${step.ordre} « ${step.intitule} » : réponse obligatoire.`);
    }
    if (step.pieceJointeRequise && (attachmentsByStep.get(step.id) ?? 0) === 0) {
      missing.push(`Étape ${step.ordre} « ${step.intitule} » : pièce justificative obligatoire.`);
    }
  }
  return missing;
}

/** Affichage d'une réponse. */
export function formatAnswer(step: Pick<StepState, "typeReponse" | "fait" | "valeur">): string {
  if (step.typeReponse === "CASE") return step.fait ? "Fait" : "Non fait";
  if (!step.valeur) return "—";
  if (step.typeReponse === "OUI_NON") return step.valeur === "OUI" ? "Oui" : "Non";
  if (step.typeReponse === "DATE") {
    const [y, m, d] = step.valeur.split("-");
    return `${d}/${m}/${y}`;
  }
  return step.valeur;
}

/** Formats de pièces justificatives acceptés (mêmes que le dépôt de documents). */
export const ALLOWED_ATTACHMENT_MIME = [
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

export function isAllowedAttachmentMime(mime: string | null | undefined): boolean {
  if (!mime) return false;
  return mime.startsWith("image/") || ALLOWED_ATTACHMENT_MIME.includes(mime);
}

export type FormatPiece = "PDF" | "IMAGE" | "TABLEUR" | "WORD" | "TEXTE";

export const FORMAT_PIECE_LABELS: Record<FormatPiece, string> = {
  PDF: "PDF",
  IMAGE: "Image / photo",
  TABLEUR: "Tableur (Excel, CSV)",
  WORD: "Document Word",
  TEXTE: "Texte",
};

/** Format d'un fichier d'après son type MIME (null = format non reconnu). */
export function formatOfMime(mime: string | null | undefined): FormatPiece | null {
  if (!mime) return null;
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return "IMAGE";
  if (
    mime === "text/csv" ||
    mime === "application/vnd.ms-excel" ||
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    return "TABLEUR";
  }
  if (mime === "application/msword" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return "WORD";
  }
  if (mime === "text/plain") return "TEXTE";
  return null;
}

/**
 * Le fichier est-il accepté pour cette étape ? Sans format imposé, tous les
 * formats du module le sont ; sinon seuls ceux cochés sur l'étape.
 */
export function isMimeAllowedForStep(mime: string | null | undefined, formatsAutorises: readonly string[]): boolean {
  if (!isAllowedAttachmentMime(mime)) return false;
  if (formatsAutorises.length === 0) return true;
  const format = formatOfMime(mime);
  return format !== null && formatsAutorises.includes(format);
}

/** « PDF ou Tableur (Excel, CSV) » — pour les consignes et messages d'erreur. */
export function formatsLabel(formatsAutorises: readonly string[]): string {
  const labels = formatsAutorises.map((f) => FORMAT_PIECE_LABELS[f as FormatPiece] ?? f);
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} ou ${labels[labels.length - 1]}`;
}
