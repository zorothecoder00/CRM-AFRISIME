"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useAction } from "@/hooks/use-action";
import {
  createActivityCategory,
  deleteActivityCategory,
  moveActivityCategory,
  renameActivityCategory,
  setActivityCategoryActif,
} from "@/actions/activity.actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export type CategoryManagerRow = { code: string; libelle: string; actif: boolean; modeles: number };

/**
 * Catégories de la bibliothèque : ajouter, renommer, ordonner, désactiver.
 * Une catégorie utilisée par des modèles ne se supprime pas : on la désactive,
 * elle n'est alors plus proposée pour les nouveaux modèles.
 */
export function CategoryManager({ categories }: { categories: CategoryManagerRow[] }) {
  const [nouveau, setNouveau] = useState("");
  const create = useAction(createActivityCategory, { successMessage: "Catégorie ajoutée." });
  const activeCount = categories.filter((c) => c.actif).length;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (nouveau.trim().length < 2) return;
    const result = await create.run({ libelle: nouveau });
    if (result.ok) setNouveau("");
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-md border text-sm">
        {categories.map((c, i) => (
          <CategoryItem
            key={c.code}
            category={c}
            first={i === 0}
            last={i === categories.length - 1}
            lastActive={c.actif && activeCount === 1}
          />
        ))}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <Input
          value={nouveau}
          onChange={(e) => setNouveau(e.target.value)}
          placeholder="Nouvelle catégorie (ex : Qualité)"
          aria-label="Nouvelle catégorie"
          maxLength={80}
        />
        <Button type="submit" variant="outline" disabled={create.isPending || nouveau.trim().length < 2}>
          <Plus className="mr-1.5 h-4 w-4" />
          Ajouter
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Une catégorie désactivée n&apos;est plus proposée pour les nouveaux modèles ; ceux qui l&apos;utilisent la gardent.
        Seule une catégorie qu&apos;aucun modèle n&apos;utilise peut être supprimée.
      </p>
    </div>
  );
}

function CategoryItem({
  category: c,
  first,
  last,
  lastActive,
}: {
  category: CategoryManagerRow;
  first: boolean;
  last: boolean;
  lastActive: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [libelle, setLibelle] = useState(c.libelle);
  const rename = useAction(renameActivityCategory, { successMessage: "Catégorie renommée." });
  const toggle = useAction(setActivityCategoryActif);
  const move = useAction(moveActivityCategory);
  const remove = useAction(deleteActivityCategory, { successMessage: "Catégorie supprimée." });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (libelle.trim() === c.libelle) return setEditing(false);
    const result = await rename.run(c.code, { libelle });
    if (result.ok) setEditing(false);
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      {editing ? (
        <form onSubmit={save} className="flex min-w-0 flex-1 items-center gap-1">
          <Input value={libelle} onChange={(e) => setLibelle(e.target.value)} className="h-8" maxLength={80} autoFocus aria-label="Libellé" />
          <Button type="submit" variant="ghost" size="icon" className="h-8 w-8" disabled={rename.isPending} aria-label="Enregistrer">
            <Check className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => {
              setLibelle(c.libelle);
              setEditing(false);
            }}
            aria-label="Annuler"
          >
            <X className="h-4 w-4" />
          </Button>
        </form>
      ) : (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className={c.actif ? "font-medium" : "text-muted-foreground line-through"}>{c.libelle}</span>
          <Badge variant="outline">{c.modeles} modèle(s)</Badge>
          {!c.actif && <Badge variant="secondary">Désactivée</Badge>}
        </div>
      )}
      {!editing && (
        <div className="flex shrink-0 items-center gap-1">
          <Switch
            checked={c.actif}
            disabled={toggle.isPending || lastActive}
            onCheckedChange={(v) => toggle.run(c.code, v)}
            aria-label={c.actif ? `Désactiver ${c.libelle}` : `Activer ${c.libelle}`}
          />
          <Button variant="ghost" size="icon" className="h-7 w-7" disabled={first || move.isPending} onClick={() => move.run(c.code, "up")} aria-label="Monter">
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" disabled={last || move.isPending} onClick={() => move.run(c.code, "down")} aria-label="Descendre">
            <ArrowDown className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditing(true)} aria-label="Renommer">
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            disabled={c.modeles > 0 || lastActive || remove.isPending}
            title={c.modeles > 0 ? "Utilisée par des modèles : désactivez-la plutôt." : undefined}
            onClick={() => {
              if (window.confirm(`Supprimer la catégorie « ${c.libelle} » ?`)) remove.run(c.code);
            }}
            aria-label="Supprimer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </li>
  );
}
