"use client";

import { RocketLaunchIcon } from "@heroicons/react/24/outline";
import { useId, useState } from "react";
import Link from "next/link";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ReviewButton } from "@/components/settings/setup-milestones";
import { Button } from "@/components/ui/button";
import { HomeCard } from "@/components/dashboard/home-card";
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { StartPracticingButton } from "@/components/users/start-practicing-button";
import { canResumeAssistant, itemHref } from "@/lib/setup-assistant";
import {
  requiredSetupItems,
  setupActionLabel,
  setupProgress,
} from "@/lib/setup-status";
import type { SetupState } from "@/lib/types";

// La configuración de la clínica, guiada: cuánto lleva, cuál es el paso
// siguiente y su botón. Desaparece al llegar al 100 %.
export function SetupCard({
  setup,
  canStartPracticing,
  defaultOpen = false,
}: {
  setup: SetupState;
  // Un administrador que aún no pasa consulta: puede empezar a hacerlo aquí.
  canStartPracticing: boolean;
  // Con los pasos a la vista: mientras no se puedan dar citas.
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const stepsId = useId();
  const { done, total, percent, next } = setupProgress(setup.milestones);
  if (!next) return null;
  const missing = total - done;
  // Si dejó el asistente a medias, cada paso sigue en él.
  const guided = canResumeAssistant(setup);
  const hrefOf = (item: typeof next) => (guided ? itemHref(item) : item.href);

  return (
    <HomeCard role="region" aria-labelledby={`${stepsId}-title`}>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={`${stepsId}-title`} className="text-base font-semibold">
              Configuración de la clínica
            </h2>
            <p className="text-sm text-muted-foreground">
              {missing === 1
                ? `Falta 1 paso de ${total}`
                : `Faltan ${missing} pasos de ${total}`}
            </p>
          </div>
          <p className="text-2xl font-semibold text-primary tabular-nums">
            {percent} %
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Progress
          value={percent}
          max={100}
          aria-label="Configuración completada"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64 text-sm">
            <p>
              Siguiente: <span className="font-semibold">{next.label}</span>
            </p>
            {next.hint && <p className="text-muted-foreground">{next.hint}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild className="h-11 sm:h-9">
              <Link href={hrefOf(next)}>{setupActionLabel(next)}</Link>
            </Button>
            {next.manual && <ReviewButton key={next.key} item={next} />}
            {next.key === "practitioner" && canStartPracticing && (
              <StartPracticingButton />
            )}
            <Button
              type="button"
              variant="ghost"
              aria-expanded={open}
              aria-controls={stepsId}
              onClick={() => setOpen(!open)}
              className="h-11 sm:h-9"
            >
              {open ? "Ocultar los pasos" : `Ver los ${total} pasos`}
            </Button>
          </div>
        </div>
        {open && (
          <ul
            id={stepsId}
            className="grid gap-x-6 gap-y-1 border-t pt-3 sm:grid-cols-2 xl:grid-cols-3"
          >
            {requiredSetupItems(setup.milestones).map((item) => (
              <li
                key={item.key}
                className="flex min-h-9 items-center gap-2 text-sm"
              >
                {item.done ? (
                  <CheckCircleIcon
                    aria-hidden
                    className="size-5 shrink-0 text-success"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="grid size-5 shrink-0 place-items-center"
                  >
                    <span className="size-4 rounded-full border-2 border-muted-foreground/40" />
                  </span>
                )}
                <span className="sr-only">
                  {item.done ? "Hecho: " : "Falta: "}
                </span>
                {item.done ? (
                  <span className="text-muted-foreground">{item.label}</span>
                ) : (
                  <Link
                    href={hrefOf(item)}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {item.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </HomeCard>
  );
}

// En «Mis pacientes» no estorba: cuánto lleva y dónde seguir.
export function SetupMiniCard({ setup }: { setup: SetupState }) {
  const { percent, next } = setupProgress(setup.milestones);
  if (!next) return null;
  return (
    <HomeCard>
      <CardHeader>
        <CardTitle icon={RocketLaunchIcon}>
          <h2 className="text-base">
            Configuración: <span className="tabular-nums">{percent} %</span>
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Progress
          value={percent}
          max={100}
          aria-label="Configuración completada"
        />
        <Link
          href="/dashboard?view=clinic"
          className="inline-block text-sm font-medium underline"
        >
          Ver qué falta
        </Link>
      </CardContent>
    </HomeCard>
  );
}
