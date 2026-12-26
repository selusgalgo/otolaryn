"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  recordDrugAllergiesAction,
  setDrugAllergiesStatusAction,
  type PatientFormState,
} from "@/lib/actions/patients";
import {
  allergiesDisplay,
  type PatientClinicalSummary,
} from "@/lib/patient-clinical-summary";
import { useUnsavedChangesWarning } from "@/lib/unsaved-changes";

// Contestar «Sin preguntar» sin salir de la consulta: desde su cabecera y
// desde el resumen de antes de firmar. Con la respuesta ya dada no pinta nada;
// corregirla se hace en la ficha.
//
// Sin <form>: el resumen de firma está dentro del formulario de la consulta y
// en React su envío le llegaría también a él.
export function AskAllergies({
  patientId,
  allergies,
  onWritingChange,
}: {
  patientId: string;
  allergies: Pick<
    PatientClinicalSummary,
    "drugAllergies" | "drugAllergiesStatus" | "drugAllergiesReviewedAt"
  >;
  // Para no dejar firmar con una alergia a medio escribir.
  onWritingChange?: (writing: boolean) => void;
}) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const errorId = useId();
  const writeButtonRef = useRef<HTMLButtonElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  // El recuadro de las alergias: al contestar, los botones desaparecen y el
  // foco pasa a él en vez de perderse.
  const boxRef = useRef<HTMLElement | null>(null);
  const answered = allergiesDisplay(allergies).tone !== "unknown";
  useUnsavedChangesWarning(!answered && writing && text.trim() !== "");

  useEffect(() => {
    if (!answered) return;
    boxRef.current?.focus();
    boxRef.current = null;
  }, [answered]);

  if (answered) return null;

  function changeWriting(next: boolean) {
    setWriting(next);
    setError(undefined);
    onWritingChange?.(next);
  }

  function save(
    from: HTMLElement,
    action: () => Promise<PatientFormState>,
    message: string,
  ) {
    const box = from.closest<HTMLElement>("[data-allergies-box]");
    setError(undefined);
    startTransition(async () => {
      let result: PatientFormState;
      try {
        result = await action();
      } catch {
        result = { error: "No se pudo guardar. Inténtalo de nuevo." };
      }
      if (!result.success) {
        setError(result.error ?? "No se pudo guardar.");
        textRef.current?.focus();
        return;
      }
      boxRef.current = box;
      setText("");
      changeWriting(false);
      toast.success(message);
    });
  }

  const errorText = error && (
    <p id={errorId} role="alert" className="text-xs text-destructive">
      {error}
    </p>
  );

  if (!writing) {
    return (
      <div className="mt-2 space-y-2 pb-1">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={(event) =>
              save(
                event.currentTarget,
                () =>
                  setDrugAllergiesStatusAction(patientId, "sin_alergias", {}),
                "Anotado en la ficha: sin alergias conocidas.",
              )
            }
          >
            {pending ? "Guardando..." : "Sin alergias conocidas"}
          </Button>
          <Button
            ref={writeButtonRef}
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => changeWriting(true)}
          >
            Anotar alergia
          </Button>
        </div>
        {errorText}
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2 pb-1">
      <Textarea
        ref={textRef}
        autoFocus
        aria-label="Alergias medicamentosas"
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        placeholder="Medicamento y reacción"
        rows={2}
        maxLength={5000}
        value={text}
        disabled={pending}
        onChange={(event) => setText(event.target.value)}
      />
      {errorText}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={(event) => {
            if (!text.trim()) {
              setError("Escribe a qué tiene alergia.");
              textRef.current?.focus();
              return;
            }
            save(
              event.currentTarget,
              () => recordDrugAllergiesAction(patientId, text),
              "Alergia anotada en la ficha.",
            );
          }}
        >
          {pending ? "Guardando..." : "Guardar alergia"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => {
            setText("");
            changeWriting(false);
            // El botón vuelve a existir tras pintar.
            requestAnimationFrame(() => writeButtonRef.current?.focus());
          }}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
