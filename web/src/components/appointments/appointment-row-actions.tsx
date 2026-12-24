"use client";

import { useRef, useState, useTransition } from "react";
import {
  PencilIcon,
  TrashIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AppointmentForm } from "@/components/appointments/appointment-form";
import {
  ConsultationActionIcon,
  useStartConsultation,
} from "@/components/appointments/start-consultation-button";
import {
  canStartConsultation,
  consultationActionLabel,
} from "@/lib/start-consultation";
import { RowActions } from "@/components/ui/row-actions";
import {
  cancelAppointmentInPlaceAction,
  deleteAppointmentInPlaceAction,
  updateAppointmentAction,
  type AppointmentFormState,
} from "@/lib/actions/appointments";
import type { PractitionerOption } from "@/lib/practitioners";
import type { Appointment, AppointmentType } from "@/lib/types";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";

interface AppointmentRowActionsProps {
  appointment: Appointment;
  patientName?: string;
  practitioners?: PractitionerOption[] | null;
  durationOptions: number[];
  appointmentTypes?: AppointmentType[];
  // admin/recepcion (el backend ya devuelve 403 a cualquier otro rol) —
  // ver AppointmentsController.remove.
  canDelete: boolean;
  // «Iniciar consulta»: profesionales y administradores (la API responde 403
  // a Recepción).
  canStartConsultation?: boolean;
}

// Acciones de una cita en la lista del día de la Agenda: cancelar y eliminar
// no redirigen (se sigue en el mismo día), y si fallan el error se ve en el
// diálogo, que se queda abierto.
//
// Same "dialogs live outside DropdownMenuContent, as siblings" pattern as
// PatientRowActions — each dialog keeps its own open state independent of
// the menu, so it stays open after the menu itself closes on select.
export function AppointmentRowActions({
  appointment,
  patientName,
  practitioners,
  durationOptions,
  appointmentTypes,
  canDelete,
  canStartConsultation: canStart = false,
}: AppointmentRowActionsProps) {
  const consultation = useStartConsultation(appointment.id);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const editDirtyRef = useRef(false);
  const [actionError, setActionError] = useState("");
  const [pending, startTransition] = useTransition();
  const boundUpdate = updateAppointmentAction.bind(null, appointment.id);

  function handleEditOpenChange(next: boolean) {
    if (next) {
      setEditOpen(true);
      return;
    }
    whenDiscardConfirmed(editDirtyRef.current, () => {
      editDirtyRef.current = false;
      setEditOpen(false);
    });
  }

  function runAction(
    action: (id: string) => Promise<AppointmentFormState>,
    close: () => void,
  ) {
    setActionError("");
    startTransition(async () => {
      const result = await action(appointment.id);
      if (result.error) {
        setActionError(result.error);
        return;
      }
      close();
    });
  }

  function handleCancelOpenChange(next: boolean) {
    setActionError("");
    setCancelOpen(next);
  }

  function handleDeleteOpenChange(next: boolean) {
    setActionError("");
    setDeleteOpen(next);
  }

  return (
    <>
      <RowActions
        overflowLabel="Más acciones para esta cita"
        actions={[
          ...(canStart && canStartConsultation(appointment)
            ? [
                {
                  id: "consultation",
                  label: consultation.pending
                    ? "Abriendo consulta..."
                    : consultationActionLabel(appointment.consultationStatus),
                  icon: (
                    <ConsultationActionIcon
                      status={appointment.consultationStatus}
                    />
                  ),
                  onSelect: consultation.start,
                },
              ]
            : []),
          {
            id: "edit",
            label: "Editar cita",
            icon: <PencilIcon />,
            onSelect: () => setEditOpen(true),
          },
          ...(appointment.status !== "cancelled"
            ? [
                {
                  id: "cancel",
                  label: "Cancelar cita",
                  icon: <XCircleIcon />,
                  onSelect: () => setCancelOpen(true),
                  destructive: true,
                },
              ]
            : []),
          ...(canDelete
            ? [
                {
                  id: "delete",
                  label: "Eliminar cita",
                  icon: <TrashIcon />,
                  onSelect: () => setDeleteOpen(true),
                  destructive: true,
                },
              ]
            : []),
        ]}
      />

      <Dialog open={editOpen} onOpenChange={handleEditOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar cita</DialogTitle>
          </DialogHeader>
          <AppointmentForm
            action={boundUpdate}
            initialValues={appointment}
            submitLabel="Guardar cambios"
            showStatus
            practitioners={practitioners}
            durationOptions={durationOptions}
            appointmentTypes={appointmentTypes}
            confirmationPatientName={patientName}
            onDirtyChange={(dirty) => {
              editDirtyRef.current = dirty;
            }}
            onSuccess={() => {
              editDirtyRef.current = false;
              setEditOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={handleCancelOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Cancelar esta cita?</DialogTitle>
            <DialogDescription>
              La cita pasa a estado &quot;Cancelada&quot; y libera el hueco en
              la agenda, pero sigue apareciendo en el historial.
            </DialogDescription>
          </DialogHeader>
          {actionError && (
            <p role="alert" className="text-sm text-destructive">
              {actionError}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => handleCancelOpenChange(false)}
              disabled={pending}
            >
              Volver
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                runAction(cancelAppointmentInPlaceAction, () =>
                  setCancelOpen(false),
                )
              }
            >
              {pending ? "Cancelando..." : "Confirmar cancelación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={handleDeleteOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Eliminar esta cita?</DialogTitle>
            <DialogDescription>
              Desaparece de la agenda. A diferencia de cancelar, no queda
              visible en el historial — para una cita que sí llegó a existir
              mejor cancelarla.
            </DialogDescription>
          </DialogHeader>
          {actionError && (
            <p role="alert" className="text-sm text-destructive">
              {actionError}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => handleDeleteOpenChange(false)}
              disabled={pending}
            >
              Volver
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                runAction(deleteAppointmentInPlaceAction, () =>
                  setDeleteOpen(false),
                )
              }
            >
              {pending ? "Eliminando..." : "Confirmar eliminación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
