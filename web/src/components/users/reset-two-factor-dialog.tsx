"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { userDisplayName } from "@/lib/doctor-name";
import type { AppUser } from "@/lib/types";

interface ResetTwoFactorDialogProps {
  user: AppUser;
  resetAction: () => Promise<{ error?: string }>;
  // Opened from the row's ⋮ menu (see UserRowActions) rather than its own
  // trigger button.
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Para quien ha perdido el móvil y los códigos de recuperación.
export function ResetTwoFactorDialog({
  user,
  resetAction,
  open,
  onOpenChange,
}: ResetTwoFactorDialogProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function confirmReset() {
    setError(null);
    startTransition(async () => {
      const state = await resetAction();
      if (state.error) {
        setError(state.error);
        return;
      }
      onOpenChange(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setError(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            ¿Restablecer la verificación en dos pasos de {userDisplayName(user)}
            ?
          </DialogTitle>
          <DialogDescription>
            Hazlo solo si ha perdido el móvil y los códigos de recuperación, y
            compruébalo antes con la persona. Se cerrarán sus sesiones y entrará
            solo con su contraseña hasta que vuelva a activarla.
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={confirmReset}
          >
            {pending ? "Restableciendo..." : "Restablecer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
