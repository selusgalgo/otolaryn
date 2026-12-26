import type { SetupStatus } from "@/lib/setup-status";
import type {
  AppointmentType,
  WhatsappBookingSettings,
  WhatsappConnection,
} from "@/lib/types";

// Hay cuenta vinculada y activa: llegan los mensajes.
export const isConnected = (connection: WhatsappConnection) =>
  connection.status === "ready";

// «Conexión»: sin cuenta, pendiente; vinculada sin activar, en curso; activa,
// completada. Si la última comprobación falló o Meta la dio de baja, requiere
// atención.
export function connectionStepStatus(
  connection: WhatsappConnection,
): SetupStatus {
  if (connection.status === "error" || connection.status === "disconnected")
    return "attention";
  if (connection.status === "pending") return "in_progress";
  if (connection.status !== "ready") return "pending";
  return connection.lastCheckError ? "attention" : "done";
}

// «Configurar citas»: hace falta al menos un profesional y un tipo de cita
// que se reserve por WhatsApp. Se puede preparar sin conexión.
export function rulesStepStatus(
  settings: WhatsappBookingSettings,
  appointmentTypes: AppointmentType[],
): SetupStatus {
  const practitioners = settings.practitionerIds.length > 0;
  const types = appointmentTypes.some((type) => type.whatsapp);
  if (practitioners && types) return "done";
  return practitioners || types ? "in_progress" : "pending";
}

// «Comprobar»: solo con la conexión activa. Completado cuando se ha
// comprobado sin problemas y las reservas están abiertas.
export function checkStepStatus(
  connection: WhatsappConnection,
  settings: WhatsappBookingSettings,
): SetupStatus {
  if (!isConnected(connection)) return "pending";
  if (connection.lastCheckError) return "attention";
  return connection.lastCheckedAt && settings.clinicEnabled
    ? "done"
    : "in_progress";
}

// La línea que se ve siempre: si está conectado, con qué número y cuándo se
// comprobó.
export function connectionSummary(connection: WhatsappConnection): string {
  switch (connection.status) {
    case "ready":
      return connection.displayPhoneNumber
        ? `Conectado con el ${connection.displayPhoneNumber}`
        : "Conectado";
    case "pending":
      return "Cuenta vinculada, falta activarla";
    case "disconnected":
      return "Desconectado: vuelve a conectar la cuenta";
    case "error":
      return "La conexión tiene un problema";
    case "unavailable":
      return "La conexión no está disponible para esta clínica";
    default:
      return "Sin conectar";
  }
}
