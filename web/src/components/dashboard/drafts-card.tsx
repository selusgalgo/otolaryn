import { ROW_LINK, RowChevron, TintIcon } from "@/components/ui/icon-row";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { DraftBadge } from "@/components/clinical-entries/draft-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <Card id="borradores" className="scroll-mt-4">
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
                <li key={draft.id}>
                  {/* Qué se va a hacer («Continuar» o «Ver») sigue en el
                      nombre de la fila, aunque a la vista sea una flecha. */}
                  <Link
                    href={`/patients/${draft.patientId}/clinical-entries/${draft.id}`}
                    className={ROW_LINK}
                  >
                    <TintIcon icon={PencilSquareIcon} tint="lilac" />
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block">
                        <span className="font-semibold">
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
                      </span>{" "}
                      {writtenByLabel(draft) && (
                        <span className="block text-detail text-muted-foreground">
                          {writtenByLabel(draft)}
                        </span>
                      )}{" "}
                      <span className="block">
                        <DraftBadge savedAt={draft.draftUpdatedAt} />
                      </span>
                    </span>{" "}
                    <span className="sr-only">
                      {canWriteDraft(draft, currentUserId)
                        ? "Continuar borrador"
                        : "Ver borrador"}
                    </span>
                    <RowChevron />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
