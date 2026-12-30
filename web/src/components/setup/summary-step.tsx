"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { SetupStatusBadge } from "@/components/settings/setup-status-badge";
import { Button } from "@/components/ui/button";
import { leaveSetupAction } from "@/lib/actions/setup-assistant";
import { itemHref, stepHref, type SetupStepKey } from "@/lib/setup-assistant";
import type { SetupState } from "@/lib/types";

export interface SummaryLine {
  step: SetupStepKey;
  label: string;
  // Varias líneas si cada una es de alguien distinto.
  value: string | string[];
}

export function SummaryStep({
  setup,
  lines,
  previous,
}: {
  setup: SetupState;
  lines: SummaryLine[];
  previous?: SetupStepKey;
}) {
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const agendaReady =
    setup.milestones.find((m) => m.key === "agenda")?.status === "done";
  const hasWhatsapp = setup.milestones.some((m) => m.key === "whatsapp");

  // Sin lo imprescindible para dar citas no se da por terminado: Inicio
  // seguirá ofreciendo continuar.
  function leave(destination: Parameters<typeof leaveSetupAction>[1]) {
    setError(undefined);
    startTransition(async () => {
      const result = await leaveSetupAction(
        agendaReady ? "done" : "later",
        destination,
      );
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="space-y-6">
      <dl className="divide-y rounded-lg border px-4">
        {lines.map((line) => (
          <div
            key={line.step}
            className="flex items-start justify-between gap-4 py-3 text-sm"
          >
            <div className="min-w-0">
              <dt className="font-medium">{line.label}</dt>
              {[line.value].flat().map((value) => (
                <dd key={value} className="break-words text-muted-foreground">
                  {value}
                </dd>
              ))}
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link
                href={stepHref(line.step)}
                aria-label={`Cambiar: ${line.label}`}
              >
                Cambiar
              </Link>
            </Button>
          </div>
        ))}
      </dl>

      <div className="grid items-start gap-4 md:grid-cols-2">
        {setup.milestones
          .filter((milestone) => milestone.key !== "whatsapp")
          .map((milestone) => {
            const missing = milestone.items.filter(
              (item) => item.required && !item.done,
            );
            return (
              <section
                key={milestone.key}
                aria-labelledby={`summary-${milestone.key}`}
                className="space-y-3 rounded-lg border p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id={`summary-${milestone.key}`} className="font-medium">
                    {milestone.title}
                  </h2>
                  <SetupStatusBadge status={milestone.status} />
                </div>
                {missing.length === 0 ? (
                  <p className="text-muted-foreground">Todo listo.</p>
                ) : (
                  <ul className="space-y-2">
                    {missing.map((item) => (
                      <li key={item.key}>
                        Falta:{" "}
                        <Link
                          href={itemHref(item)}
                          className="text-primary underline"
                        >
                          {item.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
      </div>

      {hasWhatsapp && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm">
          <p>
            Tu clínica puede recibir reservas por WhatsApp. Se configura aparte.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => leave("/settings/whatsapp-booking")}
          >
            Configurar WhatsApp
          </Button>
        </div>
      )}

      <div className="space-y-3 border-t pt-4">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {previous && (
            <Button asChild variant="outline">
              <Link href={stepHref(previous)}>Atrás</Link>
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant={agendaReady ? "outline" : "default"}
              disabled={pending}
              onClick={() => leave("/dashboard")}
            >
              Ir a Inicio
            </Button>
            {agendaReady && (
              <Button
                type="button"
                disabled={pending}
                onClick={() => leave("/appointments")}
              >
                Dar la primera cita
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
