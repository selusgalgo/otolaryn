import { redirect } from "next/navigation";
import { agendaHref, isDateKey } from "@/lib/agenda-period";

// Las citas se dan desde la Agenda o el modal de «Nueva cita»; esta dirección
// solo sigue existiendo para los enlaces guardados.
export default async function NewAppointmentPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  redirect(isDateKey(date) ? agendaHref(date) : "/appointments");
}
