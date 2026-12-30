"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Confirmación de «Descartar consulta» en el alta de una consulta: descartar borra el
// borrador del servidor y sus adjuntos, sin vuelta atrás. Mientras descarta no
// se puede cerrar (ni Escape, ni clic fuera, ni la X): salir a medias dejaría
// el borrador a medio borrar.
export function CancelConsultaDialog({
  open,
  onOpenChange,
  discarding,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  discarding: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!discarding) onOpenChange(next);
      }}
    >
      <DialogContent showCloseButton={!discarding}>
        <DialogHeader>
          <DialogTitle>¿Descartar esta consulta?</DialogTitle>
          <DialogDescription>
            Se borrará lo que has escrito y los archivos adjuntos, y no se puede
            recuperar. Si quieres seguir más tarde, vuelve y pulsa «Guardar y
            salir».
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={discarding}
          >
            Seguir escribiendo
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            disabled={discarding}
          >
            {discarding ? "Descartando..." : "Descartar y salir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
