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
// solo el icono y `accessibleLabel` su nombre; si no, se ve `label`.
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
}: {
  icon?: React.ReactNode;
  label?: string;
  accessibleLabel: string;
  title: string;
  description: string;
  confirm: string;
  done: string;
  destructive?: boolean;
  // Del botón que abre la confirmación cuando no es un icono.
  variant?: "ghost" | "outline";
  onConfirm: () => Promise<{ error?: string }>;
}) {
  const [open, setOpen] = useState(false);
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
      <DialogContent>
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
