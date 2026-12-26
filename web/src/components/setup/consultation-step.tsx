"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { AntecedenteTypesForm } from "@/components/settings/antecedente-types-form";
import { ConsentTemplatesList } from "@/components/settings/consent-templates-list";
import { InsuranceEntitiesForm } from "@/components/settings/insurance-entities-form";
import { saveConsultationStepAction } from "@/lib/actions/setup-assistant";
import type {
  AntecedenteType,
  ConsentTemplate,
  InsuranceEntity,
} from "@/lib/types";
import { StepFooter, useStepSave, type StepLinks } from "./step-footer";

function Section({
  title,
  summary,
  done,
  children,
}: {
  title: string;
  summary: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group rounded-lg border p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm">
        <span>
          <span className="flex items-center gap-2 font-medium">
            {title}
            {done && (
              <>
                <CheckCircleIcon aria-hidden className="size-5 text-success" />
                <span className="sr-only">(hecho)</span>
              </>
            )}
          </span>
          <span className="block text-muted-foreground">{summary}</span>
        </span>
        <ChevronDownIcon className="size-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

export function ConsultationStep({
  antecedentes,
  insurers,
  templates,
  reviewed,
  links,
}: {
  antecedentes: AntecedenteType[];
  insurers: InsuranceEntity[];
  templates: ConsentTemplate[];
  // Las listas que ya se dieron por revisadas.
  reviewed: { antecedentes: boolean; insurers: boolean };
  links: StepLinks;
}) {
  const { error, pending, save } = useStepSave(links.next);
  const personal = antecedentes.filter((t) => t.category === "personal");
  const familiar = antecedentes.filter((t) => t.category === "familiar");
  const activeAntecedentes = antecedentes.filter((t) => t.active).length;
  const activeInsurers = insurers.filter((i) => i.active).length;
  const hasNotice = templates.some((t) => t.kind === "informativa");
  const toReview = (["antecedentes", "insurers"] as const).filter(
    (kind) => !reviewed[kind],
  );

  return (
    <div className="space-y-4">
      <Section
        title="Antecedentes"
        summary={`${activeAntecedentes} en la lista. Son los que se marcan en la ficha del paciente.`}
        done={reviewed.antecedentes}
      >
        <div className="space-y-6">
          <section aria-labelledby="setup-personal" className="space-y-3">
            <h2 id="setup-personal" className="text-sm font-medium">
              Personales
            </h2>
            <AntecedenteTypesForm category="personal" initialTypes={personal} />
          </section>
          <section aria-labelledby="setup-familiar" className="space-y-3">
            <h2 id="setup-familiar" className="text-sm font-medium">
              Familiares
            </h2>
            <AntecedenteTypesForm category="familiar" initialTypes={familiar} />
          </section>
        </div>
      </Section>
      <Section
        title="Aseguradoras"
        summary={
          activeInsurers === 0
            ? "Ninguna todavía. Añade las que admites, si trabajas con alguna."
            : `${activeInsurers} para elegir en la ficha del paciente.`
        }
        done={reviewed.insurers}
      >
        <InsuranceEntitiesForm initialEntities={insurers} />
      </Section>
      <Section
        title="Protección de datos"
        summary={
          hasNotice
            ? "La cláusula informativa ya está escrita."
            : "Falta la cláusula informativa. El texto lo pone tu clínica."
        }
        done={hasNotice}
      >
        <ConsentTemplatesList templates={templates} />
      </Section>
      <StepFooter
        previous={links.previous}
        skipTo={links.next}
        pending={pending}
        error={error}
        label={
          toReview.length > 0
            ? "Marcar listas como revisadas y continuar"
            : "Continuar"
        }
        onContinue={() => save(() => saveConsultationStepAction(toReview))}
      />
    </div>
  );
}
