import Link from "next/link";
import { CheckIcon, ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import {
  stepHref,
  type SetupStep,
  type SetupStepKey,
} from "@/lib/setup-assistant";
import { cn } from "@/lib/utils";
import { StepHeading } from "./step-heading";

// «Paso 2 de 6» y un tramo por paso. Se puede ir a cualquiera: nada obliga a
// seguir el orden.
export function SetupProgress({
  steps,
  current,
  confirmed,
  missing,
}: {
  steps: SetupStep[];
  current: SetupStep;
  confirmed: string[];
  // Lo obligatorio que falta en cada paso. Solo se dice de los que ya se han
  // visto: los demás están por hacer.
  missing: Partial<Record<SetupStepKey, string[]>>;
}) {
  const incomplete = (key: SetupStepKey) =>
    confirmed.includes(key) && !!missing[key]?.length;
  const position = steps.findIndex((step) => step.key === current.key) + 1;
  return (
    <div className="space-y-4">
      <nav aria-label="Pasos de la configuración">
        <ol className="flex gap-1 sm:gap-2">
          {steps.map((step, index) => {
            const isCurrent = step.key === current.key;
            const lacking = incomplete(step.key);
            const done = confirmed.includes(step.key) && !lacking;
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
                      lacking && "bg-warning-strong",
                      isCurrent && "bg-primary",
                    )}
                  />
                  <span className="sr-only">
                    Paso {index + 1}: {step.title}
                    {done && " (revisado)"}
                    {lacking && " (faltan datos)"}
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
                    {lacking && (
                      <ExclamationTriangleIcon className="mr-1 inline size-3 text-warning" />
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
        {incomplete(current.key) &&
          missing[current.key]!.map((message) => (
            <p key={message} className="text-sm text-warning">
              {message}
            </p>
          ))}
      </div>
    </div>
  );
}
