"use client";

import Link from "next/link";
import { useAction } from "@/hooks/use-action";
import { deleteProcessusDocument } from "@/actions/processus.actions";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

export type ProcessusDocumentRow = {
  id: string;
  nom: string;
  uploadedByName: string;
  /** Departement destinataire, s'il y en a un. */
  departmentName?: string | null;
};

export function ProcessusDocumentsSection({
  documents,
  canManage,
}: {
  documents: ProcessusDocumentRow[];
  canManage: boolean;
}) {
  const { run: remove, isPending: removing } = useAction(deleteProcessusDocument, { successMessage: "Document supprimé." });

  if (documents.length === 0) {
    return <p className="text-sm text-muted-foreground">Aucun document.</p>;
  }

  return (
    <div className="space-y-2">
      {documents.map((doc) => (
        <div
          key={doc.id}
          className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm hover:bg-muted/50"
        >
          <Link href={`/fichiers/processus/${doc.id}`} className="flex-1 hover:underline">
            {doc.nom}
          </Link>
          <span className="text-xs text-muted-foreground">
            {doc.uploadedByName}
            {doc.departmentName && ` · Envoyé au département ${doc.departmentName}`}
          </span>
          {canManage && (
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => remove(doc.id)} disabled={removing}>
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
