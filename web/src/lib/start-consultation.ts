import type { Appointment, ClinicalEntryStatus } from "@/lib/types";

// «Iniciar consulta» (fase 2): una cita cancelada o no presentada no tiene
// consulta (la API responde 409). Aparte del botón (componente de cliente)
// para poder usarlo también en páginas de servidor.
export function canStartConsultation(
  appointment: Pick<Appointment, "status">,
): boolean {
  return appointment.status !== "cancelled" && appointment.status !== "no_show";
}

// El mismo botón abre la consulta que ya tenga la cita: que diga lo que va a
// hacer. Una cita completada decía «Iniciar consulta» y abría la ya firmada.
export function consultationActionLabel(
  status: ClinicalEntryStatus | null | undefined,
): string {
  if (status === "borrador") return "Seguir consulta";
  if (status === "firmada" || status === "historica") return "Ver consulta";
  return "Iniciar consulta";
}
