import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import {
  FIELD_KIND,
  fieldLabel,
  type ConsultationField,
  type ConsultationTemplate,
} from "@/lib/consultation-template";
import type { ClinicalEntryRevision } from "@/lib/types";

function label(template: ConsultationTemplate, field: string): string {
  if (field === "visitDate") return "Fecha de la consulta";
  if (field in FIELD_KIND) {
    return fieldLabel(template, field as ConsultationField);
  }
  return field;
}

function Value({ field, value }: { field: string; value: string | null }) {
  if (!value) {
    return <p className="text-sm text-muted-foreground">(vacío)</p>;
  }
  if (field === "visitDate") {
    return (
      <p className="text-sm">
        {formatInClinicTimeZone(value, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </p>
    );
  }
  if (FIELD_KIND[field as ConsultationField] === "rich") {
    return <RichTextContent html={value} />;
  }
  return <p className="whitespace-pre-wrap text-sm">{value}</p>;
}

// Historial de ediciones de una consulta firmada (solo administradores): cada
// guardado que cambió algo, el más reciente primero, con la versión anterior
// y la nueva de cada campo.
export function ClinicalEntryHistory({
  revisions,
  template,
}: {
  revisions: ClinicalEntryRevision[];
  template: ConsultationTemplate;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle icon={ArrowPathIcon} accent="lilac" className="text-base">
          Historial de cambios
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {revisions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nadie ha modificado esta consulta desde que se firmó.
          </p>
        ) : (
          revisions.map((revision) => (
            <details key={revision.id} className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm">
                <span className="font-medium">
                  {formatInClinicTimeZone(revision.createdAt, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                {" · "}
                {revision.editedByName}
                <span className="text-muted-foreground">
                  {" · "}
                  {Object.keys(revision.changes)
                    .map((field) => label(template, field))
                    .join(", ")}
                </span>
              </summary>
              <div className="mt-3 space-y-4">
                {Object.entries(revision.changes).map(([field, change]) => (
                  <div key={field} className="space-y-2">
                    <p className="text-sm font-medium">
                      {label(template, field)}
                    </p>
                    <div className="grid gap-2 md:grid-cols-12">
                      <div className="min-w-0 rounded-md bg-muted/50 p-2 md:col-span-6">
                        <p className="mb-1 text-xs text-muted-foreground">
                          Antes
                        </p>
                        <Value field={field} value={change.before} />
                      </div>
                      <div className="min-w-0 rounded-md bg-muted/50 p-2 md:col-span-6">
                        <p className="mb-1 text-xs text-muted-foreground">
                          Después
                        </p>
                        <Value field={field} value={change.after} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          ))
        )}
      </CardContent>
    </Card>
  );
}
