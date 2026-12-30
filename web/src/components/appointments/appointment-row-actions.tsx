"use client";

import { useState, useTransition, type ReactNode } from "react";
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
import { CancelAppointmentModal } from "@/components/appointments/cancel-appointment-button";
import { EditAppointmentModal } from "@/components/appointments/edit-appointment-dialog";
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
import { deleteAppointmentInPlaceAction } from "@/lib/actions/appointments";
import { clinicDateInputValue } from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AgendaAppointment, AppointmentType } from "@/lib/types";

// Lo que una lista de citas necesita para enseñarlas y cambiarlas.
export interface AppointmentTools {
  viewer: AgendaViewer;
  todayKey: string;
  practitioners?: PractitionerOption[] | null;
  durationOptions: number[];
  appointmentTypes?: AppointmentType[];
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
  }: AppointmentTools,
  // Tras cancelarla: el panel de la cita se cierra.
  { onCancelled }: { onCancelled?: () => void } = {},
): { actions: RowAction[]; dialogs: ReactNode } {
  const patientName = appointment.patientName ?? undefined;
  const status = useAppointmentStatus({
    appointmentId: appointment.id,
    status: appointment.status,
    patientName,
  });
  const consultation = useStartConsultation(appointment.id);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [pending, startTransition] = useTransition();

  function deleteAppointment() {
    setActionError("");
    startTransition(async () => {
      const result = await deleteAppointmentInPlaceAction(appointment.id);
      if (result.error) setActionError(result.error);
      else setDeleteOpen(false);
    });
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
            // Aparte de «Cancelar cita»: se parecen, y esta no deja rastro.
            separated: true,
          },
        ]
      : []),
  ];

  const dialogs = (
    <>
      <EditAppointmentModal
        open={editOpen}
        onOpenChange={setEditOpen}
        appointment={appointment}
        patientName={patientName}
        practitioners={practitioners}
        durationOptions={durationOptions}
        appointmentTypes={appointmentTypes}
      />

      <CancelAppointmentModal
        id={appointment.id}
        status={appointment.status}
        patientName={patientName}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onCancelled={onCancelled}
      />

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
              onClick={deleteAppointment}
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
