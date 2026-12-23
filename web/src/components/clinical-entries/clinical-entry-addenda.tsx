"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  addClinicalEntryAddendumAction,
  listClinicalEntryAddendaAction,
  type AddendumFormState,
} from "@/lib/actions/clinical-entries";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import type { ClinicalEntryAddendum } from "@/lib/types";

// Adendas de una consulta cerrada (firmada o anterior a la firma): la única
// forma de cambiarla desde la fase 2. Cada una con autor, fecha y hora, y
// motivo; no se editan ni se borran. Las añaden profesionales y
// administradores (canAdd); la API vuelve a comprobarlo. Con initialAddenda
// (página de la consulta, pedidas en el servidor) se pintan ya; sin ellas
// (panel de la ficha) se piden al montar.
export function ClinicalEntryAddenda({
  patientId,
  entryId,
  canAdd,
  initialAddenda,
}: {
  patientId: string;
  entryId: string;
  canAdd: boolean;
  initialAddenda?: ClinicalEntryAddendum[];
}) {
  const [addenda, setAddenda] = useState<ClinicalEntryAddendum[] | null>(
    initialAddenda ?? null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (initialAddenda) return;
    let cancelled = false;
    void listClinicalEntryAddendaAction(entryId).then((res) => {
      if (cancelled) return;
      if (res.addenda) setAddenda(res.addenda);
      else setLoadError(res.error ?? "No se pudieron cargar las adendas.");
    });
    return () => {
      cancelled = true;
    };
  }, [entryId, initialAddenda]);

  const list = addenda ?? [];
  if (!canAdd && addenda !== null && list.length === 0 && !loadError) {
    return null;
  }

  return (
    <section className="space-y-3" aria-labelledby={`adendas-${entryId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`adendas-${entryId}`} className="text-sm font-semibold">
          Adendas
          {list.length > 0 && (
            <span className="ml-1 font-normal text-muted-foreground">
              ({list.length})
            </span>
          )}
        </h3>
        {canAdd && (
          <AddAddendumDialog
            patientId={patientId}
            entryId={entryId}
            open={open}
            onOpenChange={setOpen}
            onAdded={(added) => {
              setAddenda((prev) => [...(prev ?? []), added]);
              setOpen(false);
            }}
          />
        )}
      </div>
      {canAdd && list.length === 0 && !loadError && (
        <p className="text-xs text-muted-foreground">
          Una consulta cerrada no se edita: si hay que corregir o completar
          algo, añádelo como adenda con su motivo.
        </p>
      )}
      {loadError && (
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
      )}
      {list.length > 0 && (
        <ol className="space-y-3">
          {list.map((addendum) => (
            <li
              key={addendum.id}
              className="rounded-lg border bg-muted/30 px-3 py-2"
            >
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {addendum.authorName}
                </span>{" "}
                ·{" "}
                {formatInClinicTimeZone(addendum.createdAt, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </p>
              <p className="mt-1 text-sm">
                <span className="font-medium">Motivo:</span> {addendum.reason}
              </p>
              <p className="mt-1 text-sm whitespace-pre-wrap">
                {addendum.content}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const initialState: AddendumFormState = {};

function AddAddendumDialog({
  patientId,
  entryId,
  open,
  onOpenChange,
  onAdded,
}: {
  patientId: string;
  entryId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (addendum: ClinicalEntryAddendum) => void;
}) {
  const ids = useId();
  const [state, formAction, pending] = useActionState(
    async (prev: AddendumFormState, formData: FormData) => {
      const result = await addClinicalEntryAddendumAction(
        patientId,
        entryId,
        prev,
        formData,
      );
      if (result.addendum) onAdded(result.addendum);
      return result;
    },
    initialState,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <PlusIcon data-icon="inline-start" />
          Añadir adenda
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={formAction} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Añadir adenda</DialogTitle>
            <DialogDescription>
              Queda unida a la consulta con tu nombre, la fecha y la hora. No se
              puede editar ni borrar después.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`${ids}-reason`}>Motivo</Label>
            <Input
              id={`${ids}-reason`}
              name="reason"
              required
              maxLength={500}
              autoComplete="off"
              placeholder="Por ejemplo: corrección del lado, resultado recibido"
              disabled={pending}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${ids}-content`}>Adenda</Label>
            <Textarea
              id={`${ids}-content`}
              name="content"
              required
              maxLength={20000}
              rows={6}
              disabled={pending}
            />
          </div>
          {state.error && (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Guardando..." : "Guardar adenda"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
