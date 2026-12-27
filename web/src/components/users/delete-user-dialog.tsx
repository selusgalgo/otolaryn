"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getUserDeletionImpactAction } from "@/lib/actions/users";
import { userDisplayName } from "@/lib/doctor-name";
import type { AppUser } from "@/lib/types";

type Impact = { drafts: number; attachments: number };

// «Se borrarán también 2 borradores de consulta que escribió, con 1 archivo
// adjunto.»
function impactText({ drafts, attachments }: Impact): string {
  const files =
    attachments === 0
      ? ""
      : attachments === 1
        ? ", con 1 archivo adjunto"
        : `, con ${attachments} archivos adjuntos`;
  return drafts === 1
    ? `Se borrará también 1 borrador de consulta que escribió${files}.`
    : `Se borrarán también ${drafts} borradores de consulta que escribió${files}.`;
}

interface DeleteUserDialogProps {
  user: AppUser;
  deleteAction: () => Promise<{ error?: string }>;
  // Opened from the row's ⋮ menu (see UserRowActions) rather than its own
  // trigger button.
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Hard delete, unlike Pacientes' "dar de baja" — an account is not a
// clinical record worth keeping around once someone leaves, so there's no
// soft-delete/reactivate path here to mirror. The backend itself refuses
// to delete your own account, the clinic's last admin, or anyone with
// appointments/clinical entries already tied to them — those errors show
// up here as-is, already written for the person reading them.
export function DeleteUserDialog({
  user,
  deleteAction,
  open,
  onOpenChange,
}: DeleteUserDialogProps) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // undefined: comprobando; null: no se ha podido comprobar.
  const [impact, setImpact] = useState<Impact | null>();
  useEffect(() => {
    if (!open) return;
    let current = true;
    setImpact(undefined);
    getUserDeletionImpactAction(user.id).then(
      (result) => current && setImpact(result),
      () => current && setImpact(null),
    );
    return () => {
      current = false;
    };
  }, [open, user.id]);

  function confirmDelete() {
    setError(null);
    startTransition(async () => {
      const state = await deleteAction();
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
          <DialogTitle>¿Eliminar a {userDisplayName(user)}?</DialogTitle>
          <DialogDescription>
            Esta acción no se puede deshacer. La persona perderá acceso a la
            plataforma de inmediato.
          </DialogDescription>
        </DialogHeader>
        {impact === undefined ? (
          <p role="status" className="text-sm text-muted-foreground">
            Comprobando si tiene borradores…
          </p>
        ) : impact === null ? (
          <p role="alert" className="text-sm text-destructive">
            No se ha podido comprobar si tiene borradores de consulta. Si los
            tiene, se borrarán también.
          </p>
        ) : (
          impact.drafts > 0 && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {impactText(impact)}
            </p>
          )
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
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
            disabled={pending || impact === undefined}
            onClick={confirmDelete}
          >
            {pending ? "Eliminando..." : "Eliminar usuario"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
