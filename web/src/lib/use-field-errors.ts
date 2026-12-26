"use client";

import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import type { FieldErrorMap } from "@/lib/form-errors";
import { type FormValues, readFormValues } from "@/lib/unsaved-changes";

const EMPTY: FieldErrorMap = {};

function sameValue(left: string[] | undefined, right: string[] | undefined) {
  return JSON.stringify(left ?? []) === JSON.stringify(right ?? []);
}

/**
 * Los errores de cada campo hasta que se corrige: en cuanto su valor deja de
 * ser el que se envió, su error desaparece (y vuelve si se deja como estaba).
 * Vale para cualquier control del formulario, también los ocultos que cambian
 * los botones (duración, paciente elegido).
 */
export function useFieldErrors(
  formRef: RefObject<HTMLFormElement | null>,
  serverErrors: FieldErrorMap | undefined,
  clientErrors: FieldErrorMap = EMPTY,
): FieldErrorMap {
  const submittedRef = useRef<FormValues | null>(null);
  const [edited, setEdited] = useState<{
    server: FieldErrorMap | undefined;
    client: FieldErrorMap;
    names: string[];
  }>({ server: serverErrors, client: clientErrors, names: [] });
  const current =
    edited.server === serverErrors && edited.client === clientErrors;
  const editedNames = current ? edited.names : [];

  // Los errores llegan con los valores que se enviaron: son la referencia.
  // Antes de pintar, para que ningún cambio llegue antes que ella.
  useLayoutEffect(() => {
    submittedRef.current = readFormValues(formRef.current);
  }, [formRef, serverErrors, clientErrors]);

  useLayoutEffect(() => {
    const errorNames = Object.keys({ ...serverErrors, ...clientErrors });
    if (errorNames.length === 0) return;
    let frame: number | null = null;

    function refresh() {
      const values = readFormValues(formRef.current);
      const submitted = submittedRef.current;
      if (!values || !submitted) return;
      const names = errorNames.filter(
        (name) => !sameValue(values[name], submitted[name]),
      );
      setEdited((previous) =>
        previous.server === serverErrors &&
        previous.client === clientErrors &&
        previous.names.join() === names.join()
          ? previous
          : { server: serverErrors, client: clientErrors, names },
      );
    }

    // Un fotograma después de teclear o de un clic que cambia un valor oculto,
    // cuando React ya ha atendido el evento. Este oyente va en captura, antes
    // que los de React: si cambiara el estado aquí, React volvería a pintar el
    // campo controlado con su valor anterior y se perdería la tecla pulsada.
    function onEvent(event: Event) {
      const form = formRef.current;
      if (!form || !(event.target instanceof Node)) return;
      if (!form.contains(event.target)) return;
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        refresh();
      });
    }

    const events = ["input", "change", "click"] as const;
    for (const name of events) document.addEventListener(name, onEvent, true);
    return () => {
      for (const name of events)
        document.removeEventListener(name, onEvent, true);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [formRef, serverErrors, clientErrors]);

  if (editedNames.length === 0) return { ...serverErrors, ...clientErrors };
  return Object.fromEntries(
    Object.entries({ ...serverErrors, ...clientErrors }).filter(
      ([name]) => !editedNames.includes(name),
    ),
  );
}
