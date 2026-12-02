import { MaintenanceForm } from "@/components/platform/maintenance-form";
import { apiFetch } from "@/lib/api";
import {
  formatMaintenanceDate,
  MAINTENANCE_MODE_LABELS,
  type HealthCheck,
  type MaintenanceHistoryEntry,
  type MaintenanceState,
} from "@/lib/maintenance";

type MaintenanceData = {
  state: MaintenanceState;
  history: MaintenanceHistoryEntry[];
  clinics: { id: string; name: string }[] | null;
};

const HEALTH_STYLES: Record<
  HealthCheck["status"],
  { label: string; className: string }
> = {
  ok: {
    label: "Correcto",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  warning: {
    label: "Revisar",
    className: "border-amber-200 bg-amber-50 text-amber-900",
  },
  error: {
    label: "Error",
    className: "border-red-200 bg-red-50 text-red-800",
  },
};

function scopeLabel(state: MaintenanceState): string {
  if (state.mode === "normal") return "—";
  return state.tenantIds.length === 0
    ? "Todas las clínicas"
    : state.tenantIds.length === 1
      ? "1 clínica"
      : `${state.tenantIds.length} clínicas`;
}

export default async function MaintenancePage() {
  const [{ state, history, clinics }, health] = await Promise.all([
    apiFetch<MaintenanceData>("/platform/maintenance"),
    apiFetch<{ checks: HealthCheck[] }>("/platform/maintenance/health").catch(
      () => null,
    ),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Mantenimiento</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Avisa a las clínicas o limita el acceso durante una incidencia o una
          intervención en el servidor.
        </p>
      </div>

      {state.revision === -1 && (
        <div
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          El fichero de estado no se puede leer, así que la plataforma está en
          mantenimiento por seguridad. Revisa el servidor y restablece el
          servicio cuando esté resuelto.
        </div>
      )}

      <section className="space-y-3 rounded-md border bg-background p-5">
        <div>
          <h2 className="font-semibold">Salud del servicio</h2>
          <p className="text-sm text-muted-foreground">
            Comprobado al abrir esta página.
          </p>
        </div>
        {!health ? (
          <p className="text-sm text-muted-foreground">
            No se han podido hacer las comprobaciones.
          </p>
        ) : (
          <ul className="divide-y">
            {health.checks.map((check) => (
              <li
                key={check.key}
                className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-start sm:gap-4"
              >
                <span
                  className={`inline-flex w-fit shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-medium ${HEALTH_STYLES[check.status].className}`}
                >
                  {HEALTH_STYLES[check.status].label}
                </span>
                <div className="min-w-0">
                  <p className="font-medium">{check.label}</p>
                  <p className="text-muted-foreground">{check.detail}</p>
                  {check.action && <p className="mt-1">{check.action}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 rounded-md border bg-background p-5">
        <div>
          <h2 className="font-semibold">
            Estado actual: {MAINTENANCE_MODE_LABELS[state.mode]}
          </h2>
          {state.updatedAt && (
            <p className="text-sm text-muted-foreground">
              {scopeLabel(state)} · Último cambio{" "}
              {formatMaintenanceDate(state.updatedAt)}
              {state.updatedBy ? ` por ${state.updatedBy.name}` : ""}
            </p>
          )}
        </div>
        {/* Sin key a propósito: tras guardar, el formulario ya muestra el
            estado nuevo y así conserva el mensaje de confirmación. */}
        <MaintenanceForm state={state} clinics={clinics} />
      </section>

      <section className="space-y-3 rounded-md border bg-background p-5">
        <div>
          <h2 className="font-semibold">Historial de cambios</h2>
          <p className="text-sm text-muted-foreground">
            Últimos 25 cambios, incluidos los hechos desde la consola del
            servidor.
          </p>
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Todavía no se ha cambiado nunca el estado.
          </p>
        ) : (
          <ul className="divide-y">
            {history.map((entry) => (
              <li
                key={entry.after.revision}
                className="grid gap-1 py-3 text-sm md:grid-cols-[11rem_1fr]"
              >
                <span className="text-muted-foreground">
                  {entry.after.updatedAt
                    ? formatMaintenanceDate(entry.after.updatedAt)
                    : "—"}
                </span>
                <div className="min-w-0 space-y-1">
                  <p>
                    {MAINTENANCE_MODE_LABELS[entry.before.mode]} →{" "}
                    <strong>{MAINTENANCE_MODE_LABELS[entry.after.mode]}</strong>
                    <span className="text-muted-foreground">
                      {" "}
                      · {scopeLabel(entry.after)} ·{" "}
                      {entry.after.updatedBy?.name ?? "—"}
                    </span>
                  </p>
                  <p className="whitespace-pre-wrap break-words text-muted-foreground">
                    {entry.after.reason}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
