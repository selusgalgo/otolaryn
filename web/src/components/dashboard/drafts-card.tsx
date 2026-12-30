import { PencilSquareIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { HomeCard } from "@/components/dashboard/home-card";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  canWriteDraft,
  responsibleLabel,
  writtenByLabel,
} from "@/lib/consultation-people";
import type { DraftGroup } from "@/lib/home-day";
import type { TodayDashboard } from "@/lib/types";
import { stripHtml, truncateText } from "@/lib/utils";

type Draft = NonNullable<TodayDashboard["drafts"]>[number];

// Mismo tope que la columna Motivo de la tabla de Consultas.
const MOTIVO_MAX_CHARS = 50;

function groupLabel(draft: Draft, currentUserId?: string): string {
  if (!draft.practitionerUserId) return "Sin profesional responsable";
  if (draft.practitionerUserId === currentUserId) return "Tus borradores";
  return responsibleLabel(draft) ?? "Profesional sin nombre";
}

// Borradores de consulta pendientes: con contenido no caducan nunca, así que
// siguen aquí hasta que se firman o se descartan. El profesional ve los que
// escribe o de los que es responsable; el administrador, en «Toda la clínica»,
// los de cada profesional, agrupados por responsable.
export function DraftsCard({
  groups,
  currentUserId,
}: {
  groups: DraftGroup<Draft>[];
  currentUserId?: string;
}) {
  const count = groups.reduce((sum, group) => sum + group.drafts.length, 0);
  if (count === 0) return null;
  return (
    <HomeCard id="borradores" className="scroll-mt-4">
      <CardHeader>
        <CardTitle icon={PencilSquareIcon} accent="lilac" className="text-base">
          Borradores pendientes ({count})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {groups.map((group) => (
          <section key={group.key} aria-labelledby={`drafts-${group.key}`}>
            <h3 id={`drafts-${group.key}`} className="text-sm font-semibold">
              {groupLabel(group.drafts[0], currentUserId)}{" "}
              <span className="font-normal text-muted-foreground">
                ({group.drafts.length})
              </span>
            </h3>
            <ul className="divide-y">
              {group.drafts.map((draft) => (
                <li key={draft.id} className="py-2">
                  <Link
                    href={`/patients/${draft.patientId}/clinical-entries/${draft.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 hover:underline"
                  >
                    <span className="text-sm">
                      <span className="font-bold">
                        {draft.patientName ?? "—"}
                      </span>
                      {" · "}
                      {draft.chiefComplaint ? (
                        truncateText(
                          stripHtml(draft.chiefComplaint),
                          MOTIVO_MAX_CHARS,
                        )
                      ) : (
                        <span className="text-muted-foreground">
                          Sin motivo todavía
                        </span>
                      )}
                      {writtenByLabel(draft) && (
                        <span className="block text-xs text-muted-foreground">
                          {writtenByLabel(draft)}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-wrap items-center gap-3">
                      <DraftBadge savedAt={draft.draftUpdatedAt} />
                      <span className="text-sm font-medium">
                        {canWriteDraft(draft, currentUserId)
                          ? "Continuar borrador →"
                          : "Ver borrador →"}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </CardContent>
    </HomeCard>
  );
}
