"use client";

import Link from "next/link";
import { useTransition } from "react";
import { toast } from "sonner";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { Button } from "@/components/ui/button";
import { setSetupReviewAction } from "@/lib/actions/settings";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { cn } from "@/lib/utils";
import { StartPracticingButton } from "@/components/users/start-practicing-button";
import type { SetupItem, SetupMilestone, SetupState } from "@/lib/types";
import { SetupStatusBadge } from "./setup-status-badge";

const REVIEW = {
  antecedentes: {
    mark: "Marcar como revisados",
    done: "Antecedentes revisados.",
    undone: "Antecedentes pendientes de revisar.",
  },
  insurers: {
    mark: "Marcar como revisadas",
    done: "Aseguradoras revisadas.",
    undone: "Aseguradoras pendientes de revisar.",
  },
} as const;

// La revisión de antecedentes y aseguradoras es lo único que se marca a
// mano; se puede desmarcar.
function ReviewButton({ item }: { item: SetupItem }) {
  const [pending, startTransition] = useTransition();
  const kind = item.key === "insurers" ? "insurers" : "antecedentes";
  const texts = REVIEW[kind];
  const toggle = () =>
    startTransition(async () => {
      const result = await setSetupReviewAction(kind, !item.done);
      if (result.error) toast.error(result.error);
      else toast.success(item.done ? texts.undone : texts.done);
    });
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      aria-label={
        item.done ? `Desmarcar: ${item.label}` : `${texts.mark}: ${item.label}`
      }
      onClick={toggle}
    >
      {pending ? "Guardando..." : item.done ? "Desmarcar" : texts.mark}
    </Button>
  );
}

function Item({
  item,
  canStartPracticing,
}: {
  item: SetupItem;
  canStartPracticing: boolean;
}) {
  return (
    <li className="flex gap-2 text-sm">
      {item.done ? (
        <CheckCircleIcon aria-hidden className="size-5 shrink-0 text-success" />
      ) : (
        <span
          aria-hidden
          className="mt-1 size-4 shrink-0 rounded-full border-2 border-muted-foreground/40"
        />
      )}
      <div className="grid min-w-0 gap-1">
        <p>
          <span className="sr-only">
            {item.done
              ? "Hecho: "
              : item.required
                ? "Falta: "
                : "Recomendado: "}
          </span>
          {item.label}
          {!item.required && (
            <span className="text-muted-foreground"> (recomendado)</span>
          )}
        </p>
        {item.hint && !item.done && (
          <p className="text-muted-foreground">{item.hint}</p>
        )}
        {item.manual && item.reviewedAt && (
          <p className="text-muted-foreground">
            Revisado el{" "}
            {formatInClinicTimeZone(item.reviewedAt, { dateStyle: "medium" })}
            {item.reviewedBy ? ` por ${item.reviewedBy}` : ""}.
          </p>
        )}
        {(!item.done || item.manual) && (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={item.href}
              className="text-primary underline"
              aria-label={`Ir a: ${item.label}`}
            >
              {item.manual ? "Revisar" : "Ir"}
            </Link>
            {item.manual && <ReviewButton item={item} />}
            {item.key === "practitioner" && canStartPracticing && (
              <StartPracticingButton />
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function Milestone({
  milestone,
  compact,
  canStartPracticing,
}: {
  milestone: SetupMilestone;
  compact: boolean;
  canStartPracticing: boolean;
}) {
  const headingId = `setup-${milestone.key}`;
  return (
    <section
      aria-labelledby={headingId}
      className="grid content-start gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="font-medium">
          {milestone.title}
          {milestone.optional && (
            <span className="font-normal text-muted-foreground">
              {" "}
              (opcional)
            </span>
          )}
        </h3>
        <SetupStatusBadge status={milestone.status} />
      </div>
      {/* En Inicio, lo completado no se detalla. */}
      {compact && milestone.status === "done" ? (
        <p className="text-sm text-muted-foreground">Todo listo.</p>
      ) : (
        <ul className="grid gap-3">
          {milestone.items.map((item) => (
            <Item
              key={item.key}
              item={item}
              canStartPracticing={canStartPracticing}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

// Los hitos de la puesta en marcha: qué falta en cada uno y dónde se
// resuelve. Se hacen en cualquier orden y se pueden dejar a medias.
export function SetupMilestones({
  state,
  compact = false,
  canStartPracticing = false,
}: {
  state: SetupState;
  // En Inicio: sin el detalle de lo ya completado.
  compact?: boolean;
  // Un administrador que aún no pasa consulta: puede empezar a hacerlo aquí.
  canStartPracticing?: boolean;
}) {
  return (
    // items-start: un hito completado en Inicio no se estira a la altura
    // del de al lado.
    <div
      className={cn(
        "grid items-start gap-4 md:grid-cols-2",
        // Con dos, a mitades: el de WhatsApp no siempre está.
        state.milestones.length > 2 && "xl:grid-cols-3",
      )}
    >
      {state.milestones.map((milestone) => (
        <Milestone
          key={milestone.key}
          milestone={milestone}
          compact={compact}
          canStartPracticing={canStartPracticing}
        />
      ))}
    </div>
  );
}
