"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  getBookingMonthAction,
  type BookingMonth,
} from "@/lib/actions/appointments";

// Las citas del mes visible. Mientras llegan las de otro mes se conserva lo
// demás (horario y duraciones), pero `ready` es false: sin ellas todas las horas
// parecerían libres.
export function useBookingMonth(monthKey: string) {
  const [loaded, setLoaded] = useState<{
    monthKey: string;
    attempt: number;
    data: BookingMonth;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    const [year, month] = monthKey.split("-").map(Number);
    getBookingMonthAction(year, month - 1).then(
      (data) => {
        if (!cancelled) setLoaded({ monthKey, attempt, data });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [monthKey, attempt]);

  const ready = loaded?.monthKey === monthKey && loaded.attempt === attempt;
  const reload = () => setAttempt((current) => current + 1);
  const status = failed ? (
    <div className="space-y-2">
      <p role="alert">No se han podido cargar las horas libres.</p>
      <Button type="button" variant="outline" size="sm" onClick={reload}>
        Reintentar
      </Button>
    </div>
  ) : ready ? undefined : (
    <p role="status">Buscando horas libres…</p>
  );

  return {
    data: loaded?.data,
    ready,
    // Lo que se enseña en lugar de las horas mientras no se sepan.
    status,
    reload,
  };
}
