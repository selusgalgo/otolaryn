"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { getMaintenanceNoticeAction } from "@/lib/actions/maintenance";
import {
  formatMaintenanceDate,
  MAINTENANCE_MODE_LABELS,
  type MaintenanceNotice,
} from "@/lib/maintenance";

const POLL_MS = 30_000;

// Aviso de servicio en la zona de clínica. Se actualiza solo cada 30 s (y al
// volver a la pestaña) para que un aviso, un "solo consulta" o su retirada
// lleguen sin recargar. Si la clínica entra o sale de mantenimiento completo
// se refresca la página, porque entonces cambia toda la pantalla (ver
// MaintenanceScreen); los formularios abiertos en "solo consulta" no se
// tocan.
export function MaintenanceBanner({
  initialNotice,
}: {
  initialNotice: MaintenanceNotice | null;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState(initialNotice);
  const blocked = useRef(initialNotice?.mode === "maintenance");

  useEffect(() => {
    setNotice(initialNotice);
    blocked.current = initialNotice?.mode === "maintenance";
  }, [initialNotice]);

  useEffect(() => {
    let active = true;
    let loading = false;
    const refresh = async () => {
      if (loading || document.visibilityState !== "visible") return;
      loading = true;
      try {
        const result = await getMaintenanceNoticeAction();
        if (!active || !result) return;
        setNotice(result.notice);
        const nowBlocked = result.notice?.mode === "maintenance";
        if (nowBlocked !== blocked.current) {
          blocked.current = nowBlocked;
          router.refresh();
        }
      } finally {
        loading = false;
      }
    };
    const interval = window.setInterval(() => void refresh(), POLL_MS);
    const onVisible = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router]);

  if (!notice || notice.mode === "maintenance") return null;

  return (
    <aside
      role={notice.mode === "notice" ? "status" : "alert"}
      aria-live="polite"
      className="mb-4 flex gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <ExclamationTriangleIcon className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong>{notice.title}</strong>
          <span className="rounded-full border border-amber-300 px-2 py-0.5 text-xs font-medium">
            {MAINTENANCE_MODE_LABELS[notice.mode]}
          </span>
        </div>
        <p className="whitespace-pre-wrap">{notice.message}</p>
        {notice.mode === "read_only" && (
          <p className="text-xs">
            Puedes consultar pacientes y agenda, pero no guardar cambios. Si
            tienes un formulario abierto, no lo cierres: podrás guardarlo en
            cuanto termine.
          </p>
        )}
        {notice.nextUpdateAt && (
          <p className="text-xs font-medium">
            Próxima actualización: {formatMaintenanceDate(notice.nextUpdateAt)}.
          </p>
        )}
      </div>
    </aside>
  );
}
