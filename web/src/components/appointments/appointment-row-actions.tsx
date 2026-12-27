"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import {
  ArrowPathIcon,
  PencilIcon,
  TrashIcon,
  UserIcon,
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
import { RowActions, type RowAction } from "@/components/ui/row-actions";
import { useAppointmentStatus } from "@/components/appointments/use-appointment-status";
import {
  appointmentNextStep,
  otherStatusSteps,
  type AgendaViewer,
} from "@/lib/appointment-next-step";
import { APPOINTMENT_STATUS_LABELS } from "@/lib/appointment-status";
import {
  cancelAppointmentInPlaceAction,
  deleteAppointmentInPlaceAction,
  updateAppointmentAction,
  type AppointmentFormState,
} from "@/lib/actions/appointments";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AgendaAppointment, AppointmentType } from "@/lib/types";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";

// Lo que una lista de citas necesita para enseñarlas y cambiarlas.
export interface AppointmentTools {
  viewer: AgendaViewer;
  todayKey: string;
  practitioners?: PractitionerOption[] | null;
  durationOptions: number[];
  appointmentTypes?: AppointmentType[];
  // Para quien guarda las citas en su propio estado (Inicio); la Agenda se
  // refresca sola (revalidatePath).
  onChanged?: () => void;
}

// Todo lo que se puede hacer con una cita además de su paso siguiente, con sus
// diálogos. Lo comparten el menú de cada fila y el panel de la cita. Cancelar
// y eliminar no redirigen (se sigue en el mismo sitio), y si fallan el error
// se ve en el diálogo, que se queda abierto.
//
// Los diálogos van aparte del menú, no dentro: así siguen abiertos cuando el
// menú se cierra al elegir.
export function useAppointmentActions(
  appointment: AgendaAppointment,
  {
    viewer,
    todayKey,
    practitioners,
    durationOptions,
    appointmentTypes,
    onChanged,
  }: AppointmentTools,
): { actions: RowAction[]; dialogs: ReactNode } {
  const patientName = appointment.patientName ?? undefined;
  const status = useAppointmentStatus({
    appointmentId: appointment.id,
    status: appointment.status,
    patientName,
    onChanged,
  });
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
      onChanged?.();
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

  const next = appointmentNextStep(appointment, viewer, todayKey);
  const actions: RowAction[] = [
    ...(viewer.canConsult &&
    canStartConsultation(appointment) &&
    // Antes de su día solo se puede abrir la que ya esté escrita.
    (appointment.consultationStatus ||
      clinicDateInputValue(appointment.scheduledAt) <= todayKey) &&
    next?.kind !== "consultation"
      ? [
          {
            id: "consultation",
            label: consultation.pending
              ? "Abriendo consulta..."
              : consultationActionLabel(appointment.consultationStatus),
            icon: (
              <ConsultationActionIcon status={appointment.consultationStatus} />
            ),
            onSelect: consultation.start,
            disabled: consultation.pending,
          },
        ]
      : []),
    ...otherStatusSteps(appointment, next, todayKey).map((to) => ({
      id: to,
      label: `Marcar como «${APPOINTMENT_STATUS_LABELS[to]}»`,
      icon: <ArrowPathIcon />,
      onSelect: () => status.change(to),
      disabled: status.pending,
    })),
    ...(appointment.patientName
      ? [
          {
            id: "patient",
            label: "Ver ficha del paciente",
            icon: <UserIcon />,
            href: `/patients/${appointment.patientId}`,
          },
        ]
      : []),
    {
      id: "edit",
      label: "Cambiar hora o datos",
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
    ...(viewer.canDelete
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
  ];

  const dialogs = (
    <>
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
              onChanged?.();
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

  return { actions, dialogs };
}

// El menú «⋯» de una cita en una lista.
export function AppointmentRowActions({
  appointment,
  tools,
}: {
  appointment: AgendaAppointment;
  tools: AppointmentTools;
}) {
  const { actions, dialogs } = useAppointmentActions(appointment, tools);
  return (
    <>
      <RowActions
        overflowLabel={
          appointment.patientName
            ? `Más acciones para la cita de ${appointment.patientName}`
            : "Más acciones para esta cita"
        }
        triggerClassName="size-11 sm:size-9"
        actions={actions.map((action) => ({ ...action, overflowOnly: true }))}
      />
      {dialogs}
    </>
  );
}
