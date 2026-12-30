"use client";

import { useState, useTransition } from "react";
import { TrashIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowActions } from "@/components/ui/row-actions";
import { discardClinicalEntryDraftAction } from "@/lib/actions/clinical-entries";

// Acciones de un borrador en la lista de la ficha: «Descartar borrador»
// (borrado real; un borrador no es historia clínica), para su autor, su
// responsable o un administrador. Una consulta firmada o anterior a la firma
// no se elimina (fase 2): no tiene acciones aquí. El diálogo queda fuera de
// RowActions para conservar su estado al activar la acción; sin acción, la
// fila conserva el espacio reservado.
export function ClinicalEntryRowActions({
  patientId,
  entryId,
  canDiscard,
}: {
  patientId: string;
  entryId: string;
  canDiscard: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <RowActions
        overflowLabel="Más acciones para este borrador"
        reserveSpaceWhenEmpty
        actions={
          canDiscard
            ? [
                {
                  id: "discard",
                  label: "Descartar borrador",
                  icon: <TrashIcon />,
                  onSelect: () => setOpen(true),
                  destructive: true,
                  overflowOnly: true,
                },
              ]
            : []
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Descartar este borrador?</DialogTitle>
            <DialogDescription>
              Se borra por completo y no se puede recuperar. Un borrador no
              forma parte de la historia clínica.
            </DialogDescription>
          </DialogHeader>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Volver
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await discardClinicalEntryDraftAction(
                    patientId,
                    entryId,
                  );
                  if (result.error) setError(result.error);
                  else setOpen(false);
                })
              }
            >
              {pending ? "Descartando..." : "Descartar borrador"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
