"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { registerDiscardDialog } from "@/lib/unsaved-changes";

// El aviso de cambios sin guardar de toda la app, en lugar del del navegador:
// al salir por un enlace, al ir atrás o al cerrar o cancelar un formulario
// con cambios (ver lib/unsaved-changes). Cerrar la pestaña o recargar sigue
// mostrando el del navegador: ahí ninguna web puede poner el suyo.
export function UnsavedChangesDialog() {
  const [open, setOpen] = useState(false);
  const resolveRef = useRef<((discard: boolean) => void) | null>(null);

  useEffect(
    () =>
      registerDiscardDialog(
        () =>
          new Promise<boolean>((resolve) => {
            // Una pregunta nueva deja sin efecto la anterior.
            resolveRef.current?.(false);
            resolveRef.current = resolve;
            setOpen(true);
          }),
      ),
    [],
  );

  function answer(discard: boolean) {
    const resolve = resolveRef.current;
    resolveRef.current = null;
    setOpen(false);
    resolve?.(discard);
  }

  // Solo mientras pregunta: montado siempre, sus ids de Radix descuadraban
  // la hidratación del resto del layout (menú de cuenta de la barra lateral).
  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && answer(false)}>
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>¿Salir sin guardar?</DialogTitle>
          <DialogDescription>
            Tienes cambios sin guardar. Si sales ahora, se perderán.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" autoFocus onClick={() => answer(false)}>
            Seguir editando
          </Button>
          <Button variant="destructive" onClick={() => answer(true)}>
            Salir sin guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
