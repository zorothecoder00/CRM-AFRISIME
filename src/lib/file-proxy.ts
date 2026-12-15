import { isStoredFileUrl, resolveMimeType } from "@/lib/document-access";

// Relais d'un fichier stocke (UploadThing) vers un utilisateur deja autorise
// par l'appelant. Utilise par toutes les routes qui servent un fichier :
// documents internes, portail externe, pieces jointes audit/gouvernance/processus.
// - inline par defaut, attachment si download (l'appelant a verifie le droit) ;
// - corps relaye en flux (pas de mise en memoire, pas de limite de taille de
//   reponse non diffusee en flux) ;
// - adresse de stockage jamais renvoyee au navigateur.

function contentDisposition(type: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function streamStoredFile(params: {
  url: string;
  nom: string;
  mimeType: string | null;
  download: boolean;
}): Promise<Response> {
  if (!isStoredFileUrl(params.url)) {
    return new Response("Ce document est un lien externe", { status: 404 });
  }

  const upstream = await fetch(params.url, { cache: "no-store" });
  if (!upstream.ok || !upstream.body) {
    return new Response("Fichier indisponible", { status: 502 });
  }

  const mimeType =
    resolveMimeType(params.mimeType, params.nom, params.url) ??
    upstream.headers.get("content-type") ??
    "application/octet-stream";

  const headers = new Headers({
    "Content-Type": mimeType,
    "Content-Disposition": contentDisposition(params.download ? "attachment" : "inline", params.nom),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  // Un fichier depose (SVG, HTML renomme...) ne doit jamais executer de script
  // sur l'origine de l'application. Le lecteur PDF de Chrome refuse de
  // s'afficher dans un contexte « sandbox », d'ou l'exception pour le PDF.
  if (mimeType !== "application/pdf") {
    headers.set(
      "Content-Security-Policy",
      "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
    );
  }

  return new Response(upstream.body, { status: 200, headers });
}
