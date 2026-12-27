import { useEffect, useState } from "react";
import { clinicMinutesOfDay } from "@/lib/clinic-time";

// La hora de la clínica, en minutos desde medianoche, al minuto. null hasta
// que se monta: el servidor y el navegador no tienen por qué coincidir.
export function useNowMinutes(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(clinicMinutesOfDay(new Date().toISOString()));
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
