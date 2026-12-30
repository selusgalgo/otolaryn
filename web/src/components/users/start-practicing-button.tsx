"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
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
import { startPracticingAction } from "@/lib/actions/users";
import { HONORIFIC_LABELS, HONORIFICS } from "@/lib/roles";
import type { Honorific } from "@/lib/types";

// Quien monta su consulta es muchas veces su único médico: activa «Pasa
// consulta» en su propio usuario desde donde se le echa en falta, sin tener
// que saber que está en Usuarios.
export function StartPracticingButton() {
  const [open, setOpen] = useState(false);
  // Sin elegir: «Dr.» por defecto ponía mal el nombre de muchas doctoras.
  const [honorific, setHonorific] = useState<Honorific | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function handleOpenChange(next: boolean) {
    setError("");
    setOpen(next);
  }

  function confirm() {
    if (honorific === null) {
      setError("Elige tu tratamiento.");
      return;
    }
    setError("");
    startTransition(async () => {
      const result = await startPracticingAction(honorific);
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(
        "Ya pasas consulta. Tu agenda sigue el horario de la clínica.",
      );
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          Yo paso consulta
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>¿Pasas consulta en esta clínica?</DialogTitle>
          <DialogDescription>
            Tendrás tu propia agenda, con el horario de la clínica, y podrás
            firmar tus consultas. Conservas tus permisos de administrador y lo
            puedes cambiar después en Usuarios.
          </DialogDescription>
        </DialogHeader>
        <fieldset
          disabled={pending}
          className="space-y-2"
          aria-describedby={error ? "start-practicing-error" : undefined}
        >
          <legend className="text-sm font-medium">Tratamiento</legend>
          {HONORIFICS.map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="startPracticingHonorific"
                value={value}
                checked={honorific === value}
                onChange={() => {
                  setError("");
                  setHonorific(value);
                }}
                className="size-4"
              />
              {HONORIFIC_LABELS[value]}
            </label>
          ))}
        </fieldset>
        {error && (
          <p
            id="start-practicing-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => handleOpenChange(false)}
          >
            Ahora no
          </Button>
          <Button type="button" disabled={pending} onClick={confirm}>
            {pending ? "Guardando..." : "Sí, paso consulta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
