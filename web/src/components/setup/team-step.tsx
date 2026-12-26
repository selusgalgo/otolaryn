"use client";

import { useState } from "react";
import { CreateUserDialog } from "@/components/users/create-user-dialog";
import { saveTeamStepAction } from "@/lib/actions/setup-assistant";
import { HONORIFIC_LABELS, HONORIFICS } from "@/lib/roles";
import {
  initialTeamChoice,
  teamProblem,
  type TeamChoice,
} from "@/lib/setup-assistant";
import type { Honorific } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/unsaved-changes";
import { StepFooter, useStepSave, type StepLinks } from "./step-footer";
import { Notice } from "@/components/ui/notice";

const CHOICES: { value: TeamChoice; title: string; hint: string }[] = [
  {
    value: "solo",
    title: "Solo yo",
    hint: "Tu agenda sigue el horario de la clínica.",
  },
  {
    value: "shared",
    title: "Yo y más profesionales",
    hint: "Cada uno con su agenda y, si hace falta, su horario.",
  },
  {
    value: "others",
    title: "Yo no, otros profesionales",
    hint: "Tú administras la clínica y no sales en la agenda.",
  },
];

export interface TeamMember {
  id: string;
  name: string;
  detail: string;
}

function People({ title, people }: { title: string; people: TeamMember[] }) {
  if (people.length === 0) return null;
  return (
    <ul aria-label={title} className="divide-y rounded-lg border px-4">
      {people.map((person) => (
        <li key={person.id} className="py-3 text-sm">
          <p className="font-medium break-words">{person.name}</p>
          <p className="break-words text-muted-foreground">{person.detail}</p>
        </li>
      ))}
    </ul>
  );
}

export function TeamStep({
  iPractice,
  otherPractitioners,
  staff,
  links,
}: {
  // Si quien configura ya figura como profesional.
  iPractice: boolean;
  otherPractitioners: TeamMember[];
  // Recepción y administración que no pasa consulta, sin contar a quien mira.
  staff: TeamMember[];
  links: StepLinks;
}) {
  const others = otherPractitioners.length;
  const [initial] = useState(() => initialTeamChoice(iPractice, others));
  const [choice, setChoice] = useState<TeamChoice | null>(initial);
  // Sin elegir: «Dr.» por defecto ponía mal el nombre de muchas doctoras.
  const [honorific, setHonorific] = useState<Honorific | null>(null);
  const { error, setError, pending, save } = useStepSave(links.next);
  useUnsavedChangesWarning(choice !== initial || honorific !== null);

  const asksHonorific =
    !iPractice && (choice === "solo" || choice === "shared");

  function handleContinue() {
    const problem =
      teamProblem(choice, others) ??
      (asksHonorific && !honorific ? "Elige tu tratamiento: Dr. o Dra." : null);
    if (problem || !choice) {
      setError(problem ?? undefined);
      return;
    }
    save(() => saveTeamStepAction(choice, honorific));
  }

  return (
    <div className="space-y-6">
      <fieldset disabled={pending} className="space-y-3">
        <legend className="mb-3 text-sm font-medium">
          ¿Quién pasa consulta en la clínica?
        </legend>
        {CHOICES.map(({ value, title, hint }) => (
          <label
            key={value}
            className="flex cursor-pointer gap-3 rounded-lg border p-4 has-checked:border-primary has-checked:bg-primary-tint has-focus-visible:ring-3 has-focus-visible:ring-ring/30"
          >
            <input
              type="radio"
              name="teamChoice"
              value={value}
              checked={choice === value}
              onChange={() => {
                setError(undefined);
                setChoice(value);
              }}
              className="mt-1 size-4 shrink-0"
            />
            <span className="text-sm">
              <span className="block font-medium">{title}</span>
              <span className="block text-muted-foreground">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {asksHonorific && (
        <fieldset disabled={pending} className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Tu tratamiento</legend>
          {HONORIFICS.map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="teamHonorific"
                value={value}
                checked={honorific === value}
                onChange={() => {
                  setError(undefined);
                  setHonorific(value);
                }}
                className="size-4"
              />
              {HONORIFIC_LABELS[value]}
            </label>
          ))}
        </fieldset>
      )}

      {iPractice && choice === "others" && (
        <Notice tone="warning">
          <p>
            Ahora figuras como profesional. Al continuar dejarás de salir en la
            agenda; tus consultas y tus citas se conservan.
          </p>
        </Notice>
      )}

      {(choice === "shared" || choice === "others" || others > 0) && (
        <section aria-labelledby="team-practitioners" className="space-y-3">
          <h2 id="team-practitioners" className="text-sm font-medium">
            Otros profesionales
          </h2>
          <People title="Otros profesionales" people={otherPractitioners} />
          <CreateUserDialog
            label="Añadir profesional"
            defaultRole="profesional"
            variant="outline"
          />
        </section>
      )}

      {choice && (
        <section aria-labelledby="team-staff" className="space-y-3">
          <div>
            <h2 id="team-staff" className="text-sm font-medium">
              Recepción (opcional)
            </h2>
            <p className="text-sm text-muted-foreground">
              Da citas y crea pacientes, sin ver las consultas.
            </p>
          </div>
          <People title="Recepción y administración" people={staff} />
          <CreateUserDialog
            label="Añadir recepción"
            defaultRole="recepcion"
            variant="outline"
          />
        </section>
      )}

      <StepFooter
        previous={links.previous}
        pending={pending}
        error={error}
        onContinue={handleContinue}
      />
    </div>
  );
}
