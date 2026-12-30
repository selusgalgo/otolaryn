import { DocumentTextIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { HomeCard } from "@/components/dashboard/home-card";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <HomeCard>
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
              <li key={entry.id} className="py-2">
                <Link
                  href={`/patients/${entry.patientId}/clinical-entries/${entry.id}`}
                  className="flex items-center justify-between gap-4 hover:underline"
                >
                  <span className="text-sm">
                    <span className="font-bold">
                      {entry.patientName ?? "—"}
                    </span>
                    {" · "}
                    {truncateText(
                      stripHtml(entry.chiefComplaint ?? ""),
                      MOTIVO_MAX_CHARS,
                    )}
                  </span>
                  <Badge>
                    {formatInClinicTimeZone(entry.visitDate, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </HomeCard>
  );
}
