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

// Un botón de Configuración que, antes de hacer algo que no se puede
// deshacer o que cambia lo que ven otros (eliminar, desactivar, revocar,
// quitar un turno), lo explica y pide confirmación. Con `icon`, el botón es
// solo el icono y `accessibleLabel` su nombre; si no, se ve `label`. Con
// `open`/`onOpenChange` no pinta botón: lo abre quien lo usa (p. ej. desde el
// menú «Más acciones» de una fila).
export function ConfirmActionButton({
  icon,
  label,
  accessibleLabel,
  title,
  description,
  confirm,
  done,
  destructive,
  variant = "ghost",
  onConfirm,
  open: controlledOpen,
  onOpenChange,
  onCloseAutoFocus,
}: {
  icon?: React.ReactNode;
  label?: string;
  // Nombre del botón; sin botón (con `open`) no hace falta.
  accessibleLabel?: string;
  title: string;
  description: string;
  confirm: string;
  done: string;
  destructive?: boolean;
  // Del botón que abre la confirmación cuando no es un icono.
  variant?: "ghost" | "outline";
  onConfirm: () => Promise<{ error?: string }>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Sin botón propio, a dónde vuelve el foco al cerrar.
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : ownOpen;
  const setOpen = (next: boolean) =>
    controlled ? onOpenChange?.(next) : setOwnOpen(next);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = await onConfirm();
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success(done);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(undefined);
      }}
    >
      {!controlled && (
        <DialogTrigger asChild>
          {icon ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={accessibleLabel}
              className="text-destructive hover:text-destructive"
            >
              {icon}
            </Button>
          ) : (
            <Button
              variant={variant}
              size={variant === "ghost" ? "sm" : "default"}
              aria-label={accessibleLabel}
            >
              {label}
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Volver
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={run}
          >
            {pending ? "Un momento..." : confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
