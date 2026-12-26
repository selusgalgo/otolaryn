import Link from "next/link";
import { CheckIcon } from "@heroicons/react/24/solid";
import { stepHref, type SetupStep } from "@/lib/setup-assistant";
import { cn } from "@/lib/utils";
import { StepHeading } from "./step-heading";

// «Paso 2 de 6» y un tramo por paso. Se puede ir a cualquiera: nada obliga a
// seguir el orden.
export function SetupProgress({
  steps,
  current,
  confirmed,
}: {
  steps: SetupStep[];
  current: SetupStep;
  confirmed: string[];
}) {
  const position = steps.findIndex((step) => step.key === current.key) + 1;
  return (
    <div className="space-y-4">
      <nav aria-label="Pasos de la configuración">
        <ol className="flex gap-1 sm:gap-2">
          {steps.map((step, index) => {
            const isCurrent = step.key === current.key;
            const done = confirmed.includes(step.key);
            return (
              <li key={step.key} className="min-w-0 flex-1">
                <Link
                  href={stepHref(step.key)}
                  aria-current={isCurrent ? "step" : undefined}
                  className="group block rounded-lg py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "block h-2 rounded-full bg-border group-hover:bg-primary-hover",
                      done && "bg-success",
                      isCurrent && "bg-primary",
                    )}
                  />
                  <span className="sr-only">
                    Paso {index + 1}: {step.title}
                    {done && " (revisado)"}
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "mt-2 hidden text-xs text-muted-foreground md:block",
                      isCurrent && "font-semibold text-foreground",
                    )}
                  >
                    {done && (
                      <CheckIcon className="mr-1 inline size-3 text-success" />
                    )}
                    {step.title}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="space-y-1">
        <p className="text-sm font-medium text-muted-foreground">
          Paso {position} de {steps.length}
          {current.optional && " · Se puede saltar"}
        </p>
        <StepHeading key={current.key}>{current.title}</StepHeading>
        <p className="text-muted-foreground">{current.description}</p>
      </div>
    </div>
  );
}
