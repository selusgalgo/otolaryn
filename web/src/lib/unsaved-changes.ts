"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const UNSAVED_CHANGES_MESSAGE =
  "Tienes cambios sin guardar. Si sales ahora, se perderán. ¿Quieres continuar?";

const activeGuards = new Set<symbol>();
// El diálogo de la app que pregunta (UnsavedChangesDialog, montado una vez en
// el layout). Sin él (fuera de la zona de la clínica), el del navegador.
let discardDialog: (() => Promise<boolean>) | null = null;
// Para dejar pasar el clic o el «atrás» que se repite tras decir que sí.
let bypassNextClick = false;
let bypassNextPop = false;
let restoringHistory = false;
let restoreTimeout: number | undefined;
let allowNextNavigation = false;
let allowNavigationTimeout: number | undefined;

function hasUnsavedChanges(): boolean {
  return activeGuards.size > 0;
}

function allowNavigationOnce(): void {
  allowNextNavigation = true;
  window.clearTimeout(allowNavigationTimeout);
  allowNavigationTimeout = window.setTimeout(() => {
    allowNextNavigation = false;
  }, 2000);
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
  if (!hasUnsavedChanges()) return;
  if (allowNextNavigation) {
    allowNextNavigation = false;
    window.clearTimeout(allowNavigationTimeout);
    return;
  }
  event.preventDefault();
  event.returnValue = "";
}

export function registerDiscardDialog(ask: () => Promise<boolean>): () => void {
  discardDialog = ask;
  return () => {
    if (discardDialog === ask) discardDialog = null;
  };
}

function askToDiscard(): Promise<boolean> {
  return discardDialog
    ? discardDialog()
    : Promise.resolve(window.confirm(UNSAVED_CHANGES_MESSAGE));
}

// Sigue en el acto si no hay cambios; si los hay, solo si se confirma en el
// diálogo de la app.
export function whenDiscardConfirmed(
  isDirty: boolean,
  proceed: () => void,
): void {
  if (!isDirty) {
    proceed();
    return;
  }
  void askToDiscard().then((discard) => {
    if (discard) proceed();
  });
}

// Para un botón que saca de la página sin ser un enlace: pregunta si algún
// formulario de la pantalla tiene cambios.
export function whenNothingUnsaved(proceed: () => void): void {
  whenDiscardConfirmed(hasUnsavedChanges(), proceed);
}

function handleDocumentClick(event: MouseEvent): void {
  if (bypassNextClick) {
    bypassNextClick = false;
    return;
  }
  if (!hasUnsavedChanges() || event.defaultPrevented || event.button !== 0)
    return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element)) return;

  const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
  if (
    !anchor ||
    anchor.hasAttribute("download") ||
    (anchor.target && anchor.target !== "_self")
  )
    return;

  const target = new URL(anchor.href, window.location.href);
  if (
    target.origin === window.location.origin &&
    target.pathname === window.location.pathname &&
    target.search === window.location.search
  ) {
    return;
  }

  // Se para el clic y, si se confirma, se repite: el diálogo de la app no
  // bloquea como el del navegador.
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  void askToDiscard().then((discard) => {
    if (!discard) return;
    allowNavigationOnce();
    bypassNextClick = true;
    anchor.click();
  });
}

function handlePopState(event: PopStateEvent): void {
  if (restoringHistory) {
    restoringHistory = false;
    window.clearTimeout(restoreTimeout);
    event.stopImmediatePropagation();
    return;
  }
  if (bypassNextPop) {
    bypassNextPop = false;
    return;
  }
  if (!hasUnsavedChanges()) return;

  // The browser has already moved one entry back when popstate fires. Stop
  // Next.js from processing that route change and return to the current one;
  // if the person confirms, go back again for real.
  event.stopImmediatePropagation();
  restoringHistory = true;
  window.clearTimeout(restoreTimeout);
  restoreTimeout = window.setTimeout(() => {
    restoringHistory = false;
  }, 2000);
  window.history.forward();
  void askToDiscard().then((discard) => {
    if (!discard) return;
    allowNavigationOnce();
    bypassNextPop = true;
    window.history.back();
  });
}

function installNavigationGuards(): void {
  window.addEventListener("beforeunload", handleBeforeUnload);
  document.addEventListener("click", handleDocumentClick, true);
  window.addEventListener("popstate", handlePopState, true);
}

function removeNavigationGuards(): void {
  window.removeEventListener("beforeunload", handleBeforeUnload);
  document.removeEventListener("click", handleDocumentClick, true);
  window.removeEventListener("popstate", handlePopState, true);
  restoringHistory = false;
  allowNextNavigation = false;
  bypassNextClick = false;
  bypassNextPop = false;
  window.clearTimeout(restoreTimeout);
  window.clearTimeout(allowNavigationTimeout);
}

function registerUnsavedChangesGuard(): () => void {
  const guardId = Symbol("unsaved-changes");
  const wasEmpty = activeGuards.size === 0;
  activeGuards.add(guardId);
  if (wasEmpty) installNavigationGuards();

  return () => {
    activeGuards.delete(guardId);
    if (activeGuards.size === 0) removeNavigationGuards();
  };
}

export function useUnsavedChangesWarning(isDirty: boolean): void {
  useEffect(() => {
    if (!isDirty) return;
    return registerUnsavedChangesGuard();
  }, [isDirty]);
}

export type FormValues = Record<string, string[]>;

export function readFormValues(
  form: HTMLFormElement | null,
): FormValues | null {
  if (!form) return null;
  const values: FormValues = {};
  const controls = Array.from(form.elements).filter(
    (
      element,
    ): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement,
  );

  for (const control of controls) {
    if (
      !control.name ||
      (control instanceof HTMLInputElement &&
        ["button", "submit", "reset", "image"].includes(control.type))
    ) {
      continue;
    }

    let controlValues: string[];
    if (
      control instanceof HTMLInputElement &&
      ["checkbox", "radio"].includes(control.type)
    ) {
      controlValues = [
        `${control.checked ? "checked" : "unchecked"}:${control.value}`,
      ];
    } else if (control instanceof HTMLInputElement && control.type === "file") {
      controlValues = Array.from(control.files ?? []).map(
        (file) => `${file.name}:${file.size}:${file.type}:${file.lastModified}`,
      );
    } else if (control instanceof HTMLSelectElement && control.multiple) {
      controlValues = Array.from(
        control.selectedOptions,
        (option) => option.value,
      );
    } else {
      controlValues = [control.value];
    }

    (values[control.name] ??= []).push(...controlValues);
  }
  return values;
}

function snapshotsMatch(left: FormValues, right: FormValues): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function useFormDirtyState(onDirtyChange?: (dirty: boolean) => void) {
  const formRef = useRef<HTMLFormElement>(null);
  const baselineRef = useRef<FormValues | null>(null);
  const frameRef = useRef<number | null>(null);
  const onDirtyChangeRef = useRef(onDirtyChange);
  const dirtyRef = useRef(false);
  const [isDirty, setIsDirty] = useState(false);
  onDirtyChangeRef.current = onDirtyChange;

  const setDirty = useCallback((dirty: boolean) => {
    if (dirtyRef.current === dirty) return;
    dirtyRef.current = dirty;
    setIsDirty(dirty);
    onDirtyChangeRef.current?.(dirty);
  }, []);

  const refreshDirty = useCallback(() => {
    const current = readFormValues(formRef.current);
    const baseline = baselineRef.current;
    setDirty(!!current && !!baseline && !snapshotsMatch(current, baseline));
  }, [setDirty]);

  const captureBaseline = useCallback(() => {
    baselineRef.current = readFormValues(formRef.current);
    setDirty(false);
  }, [setDirty]);

  const scheduleRefresh = useCallback(() => {
    if (frameRef.current !== null)
      window.cancelAnimationFrame(frameRef.current);
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      refreshDirty();
    });
  }, [refreshDirty]);

  const onInputCapture = useCallback(() => {
    refreshDirty();
    scheduleRefresh();
  }, [refreshDirty, scheduleRefresh]);

  const onChangeCapture = onInputCapture;

  // Some composite fields update hidden values after their button handler
  // runs (patient pickers, duration buttons): compare values after React
  // commits. A click alone never marks the form — a button that changes
  // nothing (Cancelar, abrir un desplegable) must not make it look edited.
  const onClickCapture = useCallback(() => {
    scheduleRefresh();
  }, [scheduleRefresh]);

  useEffect(() => {
    captureBaseline();
    return () => {
      if (frameRef.current !== null)
        window.cancelAnimationFrame(frameRef.current);
    };
  }, [captureBaseline]);

  return {
    formRef,
    isDirty,
    dirtyRef,
    markDirty: () => setDirty(true),
    scheduleRefresh,
    captureBaseline,
    onInputCapture,
    onChangeCapture,
    onClickCapture,
  };
}

// Un diálogo con formulario que, al cerrarse por Escape, por un clic fuera
// o por la X, pregunta antes de perder lo escrito. El formulario de dentro
// avisa de sus cambios con setDirty (onDirtyChange de useFormDirtyState) y,
// al guardarse, cierra con close(), que no pregunta.
export function useGuardedDialog() {
  const [open, setOpen] = useState(false);
  const dirtyRef = useRef(false);

  const onOpenChange = useCallback((next: boolean) => {
    if (next) {
      setOpen(true);
      return;
    }
    whenDiscardConfirmed(dirtyRef.current, () => {
      dirtyRef.current = false;
      setOpen(false);
    });
  }, []);

  const close = useCallback(() => {
    dirtyRef.current = false;
    setOpen(false);
  }, []);

  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  return { open, onOpenChange, close, setDirty };
}

// Un formulario con «Guardar» (useActionState): avisa al salir de la página
// —o, con onDirtyChange, al cerrar el diálogo que lo contiene— si hay
// cambios, y deja de avisar en cuanto el servidor confirma que se guardó.
// `saved` cambia con cada respuesta correcta (p. ej. state.success ? state
// : null). Se reparte formProps en el <form>.
export function useSavedFormGuard(
  saved: unknown,
  onDirtyChange?: (dirty: boolean) => void,
) {
  const dirty = useFormDirtyState(onDirtyChange);
  const { captureBaseline } = dirty;
  useUnsavedChangesWarning(dirty.isDirty);

  useEffect(() => {
    if (saved) captureBaseline();
  }, [saved, captureBaseline]);

  return {
    isDirty: dirty.isDirty,
    formProps: {
      ref: dirty.formRef,
      onInputCapture: dirty.onInputCapture,
      onChangeCapture: dirty.onChangeCapture,
      onClickCapture: dirty.onClickCapture,
    },
  };
}
