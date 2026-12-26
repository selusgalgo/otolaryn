import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { Badge } from "@/components/ui/badge";

// Etiqueta "Borrador" de una consulta que aún no está firmada, con cuándo se
// guardó por última vez. Un borrador con contenido no caduca: se queda hasta
// que se firma o se descarta. Sin estado ni hooks: sirve tanto en páginas de
// servidor (ficha, Inicio) como dentro de componentes de cliente.
export function DraftBadge({ savedAt }: { savedAt?: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge tone="warning">Borrador</Badge>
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
