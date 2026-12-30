import {
  ROW_LINK,
  RowChevron,
  RowText,
  TintIcon,
} from "@/components/ui/icon-row";
import { DocumentTextIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import type { TodayDashboard } from "@/lib/types";
import { stripHtml, truncateText } from "@/lib/utils";

const MOTIVO_MAX_CHARS = 50;

// Las consultas de hoy que no salen de una cita de hoy: por ejemplo, la de
// alguien que vino sin cita. Las demás ya están en su cita («Ver consulta»).
export function EntriesCard({
  title,
  entries,
}: {
  title: string;
  entries: NonNullable<TodayDashboard["clinicalEntries"]>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle icon={DocumentTextIcon} className="text-base">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Sin consultas registradas hoy.
          </p>
        ) : (
          <ul className="divide-y">
            {entries.map((entry) => (
              <li key={entry.id}>
                <Link
                  href={`/patients/${entry.patientId}/clinical-entries/${entry.id}`}
                  className={ROW_LINK}
                >
                  <TintIcon icon={DocumentTextIcon} tint="blue" />
                  <RowText
                    title={
                      <>
                        <span className="font-semibold">
                          {entry.patientName ?? "—"}
                        </span>
                        {" · "}
                        {truncateText(
                          stripHtml(entry.chiefComplaint ?? ""),
                          MOTIVO_MAX_CHARS,
                        )}
                      </>
                    }
                    detail={formatInClinicTimeZone(entry.visitDate, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  />
                  <RowChevron />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
