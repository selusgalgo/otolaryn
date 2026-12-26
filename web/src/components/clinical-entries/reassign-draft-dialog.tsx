"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowsRightLeftIcon } from "@heroicons/react/24/outline";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  reassignClinicalEntryAction,
  type ReassignFormState,
} from "@/lib/actions/clinical-entries";

const initialState: ReassignFormState = {};

// «Reasignar» un borrador a otro profesional (fase 2). Solo para
// administradores (la API responde 403 al resto) y solo antes de firmar. Pide
// el motivo: queda registrado quién, cuándo y por qué. Después firma el nuevo
// responsable.
export function ReassignDraftDialog({
  patientId,
  entryId,
  currentPractitionerId,
  options,
}: {
  patientId: string;
  entryId: string;
  currentPractitionerId: string | null;
  // Quien puede ser responsable (pasa consulta), como en el formulario.
  options: { id: string; label: string }[];
}) {
  const ids = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(
    reassignClinicalEntryAction.bind(null, patientId, entryId),
    initialState,
  );
  const choices = options.filter((o) => o.id !== currentPractitionerId);

  useEffect(() => {
    if (!state.success) return;
    setOpen(false);
    router.refresh();
  }, [state, router]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <ArrowsRightLeftIcon data-icon="inline-start" />
          Reasignar
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={formAction} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Reasignar la consulta</DialogTitle>
            <DialogDescription>
              La firmará el nuevo profesional responsable, con su cuenta. Queda
              registrado quién la reasigna, cuándo y por qué.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`${ids}-practitioner`}>Nuevo responsable</Label>
            <select
              id={`${ids}-practitioner`}
              name="practitionerId"
              required
              defaultValue=""
              disabled={pending}
              className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
            >
              <option value="">Elige un profesional…</option>
              {choices.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${ids}-reason`}>Motivo</Label>
            <Textarea
              id={`${ids}-reason`}
              name="reason"
              required
              maxLength={500}
              rows={3}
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
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Reasignando..." : "Reasignar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
