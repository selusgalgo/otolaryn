"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { DocumentPlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { startConsultationFromAppointmentAction } from "@/lib/actions/clinical-entries";
import { cn } from "@/lib/utils";

// «Iniciar consulta» desde una cita (fase 2), en Inicio, en la Agenda y en el
// detalle de la cita. La API abre la consulta que ya tenga esa cita (su
// borrador, o la firmada) o empieza un borrador con el profesional de la cita
// y el motivo sacado de sus notas, y se va a ella. Solo para profesionales y
// administradores (la API responde 403 a Recepción). Cuándo se ofrece:
// canStartConsultation (lib/start-consultation.ts).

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

export function StartConsultationButton({
  appointmentId,
  size = "sm",
  variant = "outline",
  className,
}: {
  appointmentId: string;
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
      <DocumentPlusIcon data-icon="inline-start" />
      {pending ? "Abriendo..." : "Iniciar consulta"}
    </Button>
  );
}
