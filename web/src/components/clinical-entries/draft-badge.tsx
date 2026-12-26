import { formatInClinicTimeZone } from "@/lib/clinic-time";

// Etiqueta "Borrador" de una consulta que aún no está firmada, con cuándo se
// guardó por última vez. Un borrador con contenido no caduca: se queda hasta
// que se firma o se descarta. Sin estado ni hooks: sirve tanto en páginas de
// servidor (ficha, Inicio) como dentro de componentes de cliente.
export function DraftBadge({ savedAt }: { savedAt?: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="inline-flex items-center rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
        Borrador
      </span>
      {savedAt && (
        <span className="text-xs text-muted-foreground">
          Guardado el{" "}
          {formatInClinicTimeZone(savedAt, {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      )}
    </span>
  );
}
