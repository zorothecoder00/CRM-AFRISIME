
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteProgramme } from "@/actions/programme.actions";

type Props = {
  programmeId: string;
  programmeNom: string;
};

export function ProgrammeDeleteButton({
  programmeId,
  programmeNom,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [error, setError] = useState("");

  function handleDelete() {
    setError("");

    startTransition(async () => {
      try {
        await deleteProgramme({ programmeId });
        setShowConfirmation(false);
        router.refresh();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Une erreur est survenue.";

        if (message.startsWith("PROGRAMME_HAS_OBJECTIVES:")) {
          const nombre = message.split(":")[1];
          setError(
            `Impossible de supprimer ce programme : il possède ${nombre} objectif(s). Veuillez les traiter avant de continuer.`
          );
        } else {
          setError(message);
        }
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          setShowConfirmation(true);
        }}
        className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50"
      >
        Supprimer
      </button>

      {showConfirmation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
          onClick={() => {
            if (!isPending) setShowConfirmation(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-programme-title"
            className="w-full max-w-md space-y-4 rounded-lg bg-background p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="delete-programme-title" className="text-lg font-semibold">
              Supprimer le programme ?
            </h2>

            <p className="text-sm text-muted-foreground">
              Voulez-vous vraiment supprimer le programme{" "}
              <strong>{programmeNom}</strong> ?
              Les projets et les bénéficiaires seront détachés du programme.
              Cette opération est irréversible.
            </p>

            {error && (
              <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowConfirmation(false)}
                className="rounded-md border px-4 py-2 text-sm hover:bg-muted disabled:opacity-50"
              >
                Annuler
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={handleDelete}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {isPending ? "Suppression..." : "Confirmer la suppression"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
