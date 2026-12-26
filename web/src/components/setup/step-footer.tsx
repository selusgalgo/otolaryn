"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { SetupStepState } from "@/lib/actions/setup-assistant";
import { stepHref, type SetupStepKey } from "@/lib/setup-assistant";

export interface StepLinks {
  previous?: SetupStepKey;
  next: SetupStepKey;
}

// Atrás y continuar, siempre a la vista. Sin onContinue, el botón envía el
// formulario que lo contiene.
export function StepFooter({
  previous,
  skipTo,
  pending,
  error,
  label = "Guardar y continuar",
  onContinue,
}: {
  previous?: SetupStepKey;
  skipTo?: SetupStepKey;
  pending: boolean;
  error?: string;
  label?: string;
  onContinue?: () => void;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 -mb-4 space-y-3 rounded-b-xl border-t bg-card px-4 py-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {previous ? (
          <Button asChild variant="outline">
            <Link href={stepHref(previous)}>Atrás</Link>
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center gap-3">
          {skipTo && (
            <Button asChild variant="ghost">
              <Link href={stepHref(skipTo)}>Saltar por ahora</Link>
            </Button>
          )}
          <Button
            type={onContinue ? "button" : "submit"}
            disabled={pending}
            onClick={onContinue}
          >
            {pending ? "Guardando..." : label}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Guarda con una acción y pasa al siguiente; si falla, se queda con el error.
export function useStepSave(next: SetupStepKey) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function save(action: () => Promise<SetupStepState>) {
    setError(undefined);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else router.push(stepHref(next));
    });
  }

  return { error, setError, pending, save };
}
