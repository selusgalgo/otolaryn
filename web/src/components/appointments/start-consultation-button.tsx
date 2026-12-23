"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import {
  DocumentPlusIcon,
  DocumentTextIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { startConsultationFromAppointmentAction } from "@/lib/actions/clinical-entries";
import { consultationActionLabel } from "@/lib/start-consultation";
import type { ClinicalEntryStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

// «Iniciar consulta» desde una cita (fase 2), en Inicio, en la Agenda, en el
// detalle de la cita y en la ficha. La API abre la consulta que ya tenga esa
// cita (su borrador, o la firmada) o empieza un borrador con el profesional
// de la cita y el motivo sacado de sus notas, y se va a ella. Según lo que ya
// haya, el botón dice «Iniciar», «Seguir» o «Ver consulta». Solo para
// profesionales y administradores (la API responde 403 a Recepción). Cuándo
// se ofrece: canStartConsultation (lib/start-consultation.ts).

export function useStartConsultation(appointmentId: string) {
  const [pending, startTransition] = useTransition();
  function start() {
    startTransition(async () => {
      // Si va bien, la acción redirige a la consulta y no vuelve.
      const result =
        await startConsultationFromAppointmentAction(appointmentId);
      if (result?.error) toast.error(result.error);
    });
  }
  return { start, pending };
}

// Empezar (documento con +), seguir escribiendo (lápiz) o leer (documento).
export function ConsultationActionIcon({
  status,
  ...props
}: { status: ClinicalEntryStatus | null | undefined } & React.ComponentProps<
  typeof DocumentPlusIcon
>) {
  const Icon =
    status === "borrador"
      ? PencilSquareIcon
      : status === "firmada" || status === "historica"
        ? DocumentTextIcon
        : DocumentPlusIcon;
  return <Icon {...props} />;
}

export function StartConsultationButton({
  appointmentId,
  consultationStatus,
  label,
  size = "sm",
  variant = "outline",
  className,
}: {
  appointmentId: string;
  consultationStatus?: ClinicalEntryStatus | null;
  // Para decir de qué cita es (la ficha: «Iniciar consulta de las 17:00»).
  label?: string;
  size?: "sm" | "default";
  variant?: "outline" | "default";
  className?: string;
}) {
  const { start, pending } = useStartConsultation(appointmentId);
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      onClick={start}
      disabled={pending}
      className={cn("w-fit", className)}
    >
      <ConsultationActionIcon
        status={consultationStatus}
        data-icon="inline-start"
      />
      {pending
        ? "Abriendo..."
        : (label ?? consultationActionLabel(consultationStatus))}
    </Button>
  );
}
