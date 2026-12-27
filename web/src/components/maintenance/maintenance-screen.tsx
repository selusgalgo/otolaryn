import { WrenchScrewdriverIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/lib/actions/auth";
import {
  formatMaintenanceDate,
  type MaintenanceNotice,
} from "@/lib/maintenance";

// Sustituye toda la zona de clínica mientras dura un mantenimiento completo.
// No se carga nada más: la API respondería 503 a cualquier otra consulta.
export function MaintenanceScreen({ notice }: { notice: MaintenanceNotice }) {
  return (
    <div className="grid min-h-screen place-items-center bg-surface px-4 py-10">
      <section
        role="alert"
        className="w-full max-w-lg space-y-4 rounded-lg border bg-background p-6 shadow-sm"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-warning-soft text-warning">
            <WrenchScrewdriverIcon className="size-5" />
          </span>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Mantenimiento temporal
            </p>
            <h1 className="text-xl font-bold">{notice.title}</h1>
          </div>
        </div>
        <p className="whitespace-pre-wrap text-sm">{notice.message}</p>
        {notice.nextUpdateAt && (
          <p className="text-sm font-medium">
            Próxima actualización: {formatMaintenanceDate(notice.nextUpdateAt)}.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Los datos de la clínica están a salvo. Esta pantalla se actualiza sola
          cuando el servicio vuelve.
        </p>
        <form action={logoutAction}>
          <Button type="submit" variant="outline">
            Cerrar sesión
          </Button>
        </form>
      </section>
    </div>
  );
}
