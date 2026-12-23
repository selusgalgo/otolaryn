import type { Appointment } from "@/lib/types";

// «Iniciar consulta» (fase 2): una cita cancelada o no presentada no tiene
// consulta (la API responde 409). Aparte del botón (componente de cliente)
// para poder usarlo también en páginas de servidor.
export function canStartConsultation(
  appointment: Pick<Appointment, "status">,
): boolean {
  return appointment.status !== "cancelled" && appointment.status !== "no_show";
}
