import Link from "next/link";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { responsibleLabel } from "@/lib/consultation-people";
import {
  ALL_CONSULTATION_FIELDS,
  FIELD_KIND,
  fieldLabel,
  type ConsultationField,
  type ConsultationTemplate,
} from "@/lib/consultation-template";
import type { ClinicalEntry } from "@/lib/types";
import { stripHtml, truncateText } from "@/lib/utils";

// La exploración, el informe y quién lo envía, en la consulta completa.
const SHOWN: ConsultationField[] = [
  "chiefComplaint",
  "evolution",
  "diagnosis",
  "treatment",
  "followUpNotes",
];

// En una revisión, qué se vio y qué se mandó la última vez, sin salir de la
// consulta que se está escribiendo. Plegado enseña la fecha y el diagnóstico.
export function LastVisitSummary({
  entry,
  template,
}: {
  entry: ClinicalEntry;
  template: ConsultationTemplate;
}) {
  const doctor = responsibleLabel(entry);
  const headline = stripHtml(entry.diagnosis || entry.chiefComplaint || "");
  const fields = ALL_CONSULTATION_FIELDS.filter(
    (field) => SHOWN.includes(field) && entry[field]?.trim(),
  );
  return (
    <details className="group rounded-lg border bg-card text-sm shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <span className="min-w-0">
          <span className="font-medium">
            Última consulta:{" "}
            {formatInClinicTimeZone(entry.visitDate, { dateStyle: "medium" })}
          </span>
          {headline && (
            <span className="text-muted-foreground">
              {" · "}
              {truncateText(headline, 80)}
            </span>
          )}
        </span>
        <ChevronDownIcon
          aria-hidden
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-3 border-t px-4 py-3">
        {doctor && <p className="text-muted-foreground">{doctor}</p>}
        {fields.length === 0 && (
          <p className="text-muted-foreground">No tiene texto.</p>
        )}
        {fields.map((field) => (
          <section key={field} className="space-y-1">
            <h3 className="text-sm font-medium">
              {fieldLabel(template, field)}
            </h3>
            {FIELD_KIND[field] === "rich" ? (
              <RichTextContent html={entry[field] ?? ""} />
            ) : (
              <p className="whitespace-pre-wrap">{entry[field]}</p>
            )}
          </section>
        ))}
        {/* En otra pestaña: no se deja a medias lo que se está escribiendo. */}
        <Link
          href={`/patients/${entry.patientId}/clinical-entries/${entry.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block font-medium underline underline-offset-2"
        >
          Ver la consulta completa (se abre en otra pestaña)
        </Link>
      </div>
    </details>
  );
}
