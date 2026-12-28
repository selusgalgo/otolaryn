"use client";

import { useState, useTransition } from "react";
import {
  CalendarDaysIcon,
  NoSymbolIcon,
  PencilIcon,
  ShieldExclamationIcon,
  TrashIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import { DeactivateUserDialog } from "@/components/users/deactivate-user-dialog";
import { DeleteUserDialog } from "@/components/users/delete-user-dialog";
import { EditUserDialog } from "@/components/users/edit-user-dialog";
import { ResetTwoFactorDialog } from "@/components/users/reset-two-factor-dialog";
import type { UserFormState } from "@/lib/actions/users";
import { userDisplayName } from "@/lib/doctor-name";
import { RowActions } from "@/components/ui/row-actions";
import type { AppUser } from "@/lib/types";

interface UserRowActionsProps {
  user: AppUser;
  updateAction: (
    prevState: UserFormState,
    formData: FormData,
  ) => Promise<UserFormState>;
  resetPasswordAction: (
    prevState: UserFormState,
    formData: FormData,
  ) => Promise<UserFormState>;
  // Omitted on /platform's tenant-users table — superadmin can edit a
  // clinic's users but there's no platform-level delete endpoint (deleting
  // a clinic's admin/staff is that clinic's own admin's call, not
  // superadmin's, at least for now). The menu just skips the item and its
  // dialog when this isn't passed, rather than needing a near-duplicate
  // component for that one page.
  deleteAction?: () => Promise<{ error?: string }>;
  // Same reasoning/omission as deleteAction — deactivating is that clinic's
  // own admin's call too.
  setActiveAction?: (active: boolean) => Promise<{ error?: string }>;
  // Solo sale si el usuario la tiene activada, y nunca en la propia fila: la
  // de uno se desactiva en «Mi cuenta», con un código.
  resetTwoFactorAction?: () => Promise<{ error?: string }>;
  // La fila del propio administrador: sin Desactivar ni Eliminar y con el rol
  // bloqueado, porque la API rechaza siempre esas tres cosas sobre uno mismo.
  isSelf?: boolean;
  // Su horario, turnos y ausencias: solo para quien pasa consulta.
  scheduleHref?: string;
}

// Same "dialogs live outside DropdownMenuContent, as siblings" pattern as
// AppointmentRowActions/PatientRowActions — each dialog keeps its own open
// state, driven by the menu items here, so it stays open after the menu
// itself closes on select.
export function UserRowActions({
  user,
  updateAction,
  resetPasswordAction,
  deleteAction: deleteActionProp,
  setActiveAction: setActiveActionProp,
  resetTwoFactorAction: resetTwoFactorActionProp,
  isSelf = false,
  scheduleHref,
}: UserRowActionsProps) {
  const setActiveAction = isSelf ? undefined : setActiveActionProp;
  const deleteAction = isSelf ? undefined : deleteActionProp;
  const resetTwoFactorAction =
    !isSelf && user.twoFactorEnabled ? resetTwoFactorActionProp : undefined;
  const [resetTwoFactorOpen, setResetTwoFactorOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [reactivating, startReactivating] = useTransition();

  return (
    <>
      <RowActions
        overflowLabel={`Más acciones para ${userDisplayName(user)}`}
        alignWithMenu
        actions={[
          {
            id: "edit",
            label: `Editar a ${userDisplayName(user)}`,
            visibleLabel: "Editar",
            icon: <PencilIcon />,
            onSelect: () => setEditOpen(true),
          },
          ...(scheduleHref
            ? [
                {
                  id: "schedule",
                  label: `Horario y ausencias de ${userDisplayName(user)}`,
                  icon: <CalendarDaysIcon />,
                  href: scheduleHref,
                  overflowOnly: true,
                },
              ]
            : []),
          ...(resetTwoFactorAction
            ? [
                {
                  id: "reset-two-factor",
                  label: `Restablecer la verificación en dos pasos de ${userDisplayName(user)}`,
                  icon: <ShieldExclamationIcon />,
                  onSelect: () => setResetTwoFactorOpen(true),
                  overflowOnly: true,
                },
              ]
            : []),
          ...(setActiveAction
            ? [
                user.active
                  ? {
                      id: "deactivate",
                      label: `Desactivar a ${userDisplayName(user)}`,
                      icon: <NoSymbolIcon />,
                      onSelect: () => setDeactivateOpen(true),
                      overflowOnly: true,
                    }
                  : {
                      id: "reactivate",
                      label: `Reactivar a ${userDisplayName(user)}`,
                      icon: <CheckCircleIcon />,
                      onSelect: () =>
                        startReactivating(async () => {
                          await setActiveAction(true);
                        }),
                      disabled: reactivating,
                      overflowOnly: true,
                    },
              ]
            : []),
          ...(deleteAction
            ? [
                {
                  id: "delete",
                  label: `Eliminar a ${userDisplayName(user)}`,
                  icon: <TrashIcon />,
                  onSelect: () => setDeleteOpen(true),
                  destructive: true,
                  overflowOnly: true,
                },
              ]
            : []),
        ]}
      />

      <EditUserDialog
        user={user}
        updateAction={updateAction}
        resetPasswordAction={resetPasswordAction}
        lockRole={isSelf}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      {resetTwoFactorAction && (
        <ResetTwoFactorDialog
          user={user}
          resetAction={resetTwoFactorAction}
          open={resetTwoFactorOpen}
          onOpenChange={setResetTwoFactorOpen}
        />
      )}
      {setActiveAction && (
        <DeactivateUserDialog
          user={user}
          deactivateAction={() => setActiveAction(false)}
          open={deactivateOpen}
          onOpenChange={setDeactivateOpen}
        />
      )}
      {deleteAction && (
        <DeleteUserDialog
          user={user}
          deleteAction={deleteAction}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
    </>
  );
}
