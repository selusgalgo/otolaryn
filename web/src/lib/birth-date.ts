import { clinicDateInputValue } from "@/lib/clinic-time";

// El `max` del campo de fecha de nacimiento: hoy, la misma regla que la API.
// Una ficha antigua que ya la tiene futura se queda sin tope, para poder
// editar lo demás sin que el navegador lo impida.
export function latestBirthDate(current?: string | null): string | undefined {
  const today = clinicDateInputValue(new Date().toISOString());
  return current && current.slice(0, 10) > today ? undefined : today;
}
