import { Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isStoredFileUrl, previewKind, resolveMimeType } from "@/lib/document-access";
import { fetchStoredFile, parseDocx, parseXlsx, type DocxBlock, type DocxParagraph } from "@/lib/document-preview";

// Visionneuse integree d'un fichier : il est lu via une route protegee
// (fileHref — jamais via son adresse de stockage), affiche dans la page, et le
// bouton de telechargement n'apparait que si canDownload. Utilisee par la
// fiche document, le portail externe et les pieces jointes
// audit/gouvernance/processus ; chaque route verifie elle-meme les droits.

type Props = {
  /** Route protegee qui sert le fichier en affichage ; « telecharger=1 » y est ajoute pour le telechargement. */
  fileHref: string;
  nom: string;
  url: string;
  mimeType: string | null;
  canDownload: boolean;
};

export async function DocumentViewer({ fileHref, nom, url, mimeType, canDownload }: Props) {
  if (!isStoredFileUrl(url)) {
    // Lien saisi a la main vers un outil externe (Drive, SharePoint...) : rien
    // a relayer, l'acces est gere par cet outil.
    return (
      <div className="space-y-2 text-sm">
        <p className="text-muted-foreground">Ce document est un lien vers un espace externe.</p>
        <Button asChild variant="outline" size="sm">
          <a href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="mr-1.5 h-4 w-4" />
            Ouvrir le lien
          </a>
        </Button>
      </div>
    );
  }

  const downloadHref = `${fileHref}${fileHref.includes("?") ? "&" : "?"}telecharger=1`;
  const kind = previewKind(resolveMimeType(mimeType, nom, url));

  let content: React.ReactNode;
  if (kind === "pdf") {
    content = (
      <iframe
        src={`${fileHref}#toolbar=0&navpanes=0`}
        title={nom}
        className="h-[75vh] w-full rounded-md border"
      />
    );
  } else if (kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    content = <img src={fileHref} alt={nom} className="max-h-[75vh] w-full rounded-md border object-contain" />;
  } else if (kind === "text") {
    content = <iframe src={fileHref} title={nom} className="h-[60vh] w-full rounded-md border bg-white" />;
  } else if (kind === "docx" || kind === "xlsx") {
    const buffer = await fetchStoredFile(url);
    const preview = buffer ? (kind === "docx" ? await parseDocx(buffer) : await parseXlsx(buffer)) : null;
    if (!preview) {
      content = <Unavailable canDownload={canDownload} reason="Le fichier n'a pas pu être lu pour l'aperçu." />;
    } else if ("blocks" in preview) {
      content = (
        <div className="max-h-[75vh] overflow-auto rounded-md border bg-white p-6 text-sm text-neutral-900">
          {preview.blocks.length === 0 ? (
            <p className="text-muted-foreground">Document vide.</p>
          ) : (
            <DocxBlocks blocks={preview.blocks} />
          )}
          {preview.truncated && (
            <p className="mt-4 text-xs text-muted-foreground">Aperçu limité au début du document.</p>
          )}
        </div>
      );
    } else {
      content = (
        <div className="space-y-4">
          {preview.sheets.map((sheet) => (
            <div key={sheet.name} className="space-y-1">
              <p className="text-sm font-medium">{sheet.name}</p>
              <div className="max-h-[60vh] overflow-auto rounded-md border">
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {sheet.rows.map((row, r) => (
                      <tr key={r} className={r === 0 ? "bg-muted font-medium" : undefined}>
                        {row.map((cell, c) => (
                          <td key={c} className="whitespace-pre-wrap border px-2 py-1 align-top">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(sheet.truncatedRows || sheet.truncatedCols) && (
                <p className="text-xs text-muted-foreground">Aperçu limité aux premières lignes/colonnes.</p>
              )}
            </div>
          ))}
          {preview.truncatedSheets && (
            <p className="text-xs text-muted-foreground">Seules les premières feuilles sont affichées.</p>
          )}
        </div>
      );
    }
  } else {
    content = (
      <Unavailable
        canDownload={canDownload}
        reason="Aperçu en ligne non disponible pour ce format (par exemple les anciens fichiers Word/Excel .doc/.xls)."
      />
    );
  }

  return (
    <div className="space-y-3">
      {content}
      {canDownload && (
        <div className="flex flex-wrap gap-2">
          {(kind === "pdf" || kind === "image" || kind === "text") && (
            <Button asChild variant="outline" size="sm">
              <a href={fileHref} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-1.5 h-4 w-4" />
                Ouvrir dans un onglet
              </a>
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <a href={downloadHref}>
              <Download className="mr-1.5 h-4 w-4" />
              Télécharger
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}

function Unavailable({ reason, canDownload }: { reason: string; canDownload: boolean }) {
  return (
    <p className="text-sm text-muted-foreground">
      {reason}{" "}
      {canDownload
        ? "Vous pouvez le télécharger ci-dessous."
        : "Demandez au déposant de le convertir en PDF."}
    </p>
  );
}

function DocxBlocks({ blocks }: { blocks: DocxBlock[] }) {
  return (
    <>
      {blocks.map((block, i) =>
        block.kind === "table" ? (
          <table key={i} className="my-3 w-full border-collapse">
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border px-2 py-1 align-top">
                      <DocxBlocks blocks={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <DocxPara key={i} para={block} />
        )
      )}
    </>
  );
}

function DocxPara({ para }: { para: DocxParagraph }) {
  const runs = para.runs.map((run, i) => (
    <span
      key={i}
      className={[run.bold && "font-semibold", run.italic && "italic", run.underline && "underline"]
        .filter(Boolean)
        .join(" ") || undefined}
    >
      {run.text}
    </span>
  ));
  const className = "whitespace-pre-wrap";
  if (para.style === "h1") return <h2 className={`${className} mb-2 mt-4 text-xl font-bold`}>{runs}</h2>;
  if (para.style === "h2") return <h3 className={`${className} mb-2 mt-3 text-lg font-semibold`}>{runs}</h3>;
  if (para.style === "h3") return <h4 className={`${className} mb-1 mt-3 font-semibold`}>{runs}</h4>;
  if (para.style === "li") return <p className={`${className} my-0.5 pl-5 before:-ml-4 before:mr-2 before:content-['•']`}>{runs}</p>;
  return <p className={`${className} my-1 min-h-[1em]`}>{runs}</p>;
}
