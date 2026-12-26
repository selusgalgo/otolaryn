import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import type { ClinicalEntry } from "@/lib/types";

// Lo que ve recepción en lugar del contenido de una consulta, que la API le
// manda vacío: puede imprimir el tratamiento o el informe para entregarlos.
export function RestrictedConsulta({
  entry,
  pageHref,
}: {
  entry: ClinicalEntry;
  pageHref: string;
}) {
  const printable = [
    entry.hasTreatment && {
      href: `${pageHref}/treatment-pdf`,
      label: "Imprimir tratamiento",
    },
    entry.hasReport && {
      href: `${pageHref}/report-pdf`,
      label: "Imprimir informe",
    },
  ].filter((item) => !!item);

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">
        El contenido solo lo ven los profesionales y los administradores.
      </p>
      {printable.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {printable.map((item) => (
            <Button key={item.href} asChild size="sm" variant="outline">
              <a href={item.href} target="_blank" rel="noopener noreferrer">
                <ArrowDownTrayIcon data-icon="inline-start" />
                {item.label}
              </a>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
