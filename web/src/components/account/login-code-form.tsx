"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  verifyTwoFactorAction,
  type TwoFactorLoginState,
} from "@/lib/actions/auth";
import { keepValuesOnSubmit } from "@/lib/form-submit";

const initialState: TwoFactorLoginState = {};

// El segundo paso para entrar: el código de la app del móvil o, sin él, uno de
// recuperación.
export function LoginCodeForm({
  identifier,
  redirectTarget,
  onBack,
}: {
  identifier: string;
  redirectTarget: string;
  onBack: () => void;
}) {
  const [state, formAction, pending] = useActionState(
    verifyTwoFactorAction,
    initialState,
  );
  const [recovery, setRecovery] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [recovery]);
  // Un código que no vale se vuelve a escribir entero.
  useEffect(() => {
    if (state.error && !state.restart) inputRef.current?.select();
  }, [state]);

  if (state.restart) {
    return (
      <div className="mt-8 space-y-6">
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
        <Button type="button" size="lg" className="w-full" onClick={onBack}>
          Volver a entrar
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={keepValuesOnSubmit(formAction)} className="mt-8 space-y-6">
      <input type="hidden" name="identifier" value={identifier} />
      <input type="hidden" name="redirect" value={redirectTarget} />
      <div className="space-y-2">
        <Label htmlFor="code">
          {recovery ? "Código de recuperación" : "Código de 6 cifras"}
        </Label>
        <Input
          // Otro campo, no el mismo con otro nombre: no arrastra lo escrito.
          key={recovery ? "recovery" : "app"}
          ref={inputRef}
          id="code"
          name="code"
          type="text"
          inputMode={recovery ? "text" : "numeric"}
          autoComplete={recovery ? "off" : "one-time-code"}
          autoCapitalize={recovery ? "characters" : undefined}
          maxLength={recovery ? 20 : 7}
          required
          disabled={pending}
          aria-invalid={!!state.error}
          aria-describedby={state.error ? "code-hint code-error" : "code-hint"}
        />
        <p id="code-hint" className="text-sm text-muted-foreground">
          {recovery
            ? "Uno de los 10 que guardaste al activar la verificación. Cada uno sirve una sola vez."
            : "Ábrelo en la aplicación de tu móvil (Google Authenticator, Microsoft Authenticator…)."}
        </p>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="rememberDevice"
          name="rememberDevice"
          disabled={pending}
          aria-describedby="rememberDevice-hint"
        />
        <div className="space-y-1">
          <Label htmlFor="rememberDevice" className="font-normal">
            Recordar este equipo 30 días
          </Label>
          <p id="rememberDevice-hint" className="text-xs text-muted-foreground">
            No lo marques en un ordenador que no sea tuyo o de la clínica.
          </p>
        </div>
      </div>
      {state.error && (
        <p id="code-error" role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Comprobando..." : "Entrar"}
      </Button>
      <div className="flex flex-col items-center gap-1">
        <Button
          type="button"
          variant="link"
          size="sm"
          disabled={pending}
          onClick={() => setRecovery((value) => !value)}
        >
          {recovery
            ? "Usar el código del móvil"
            : "No tengo el móvil: usar un código de recuperación"}
        </Button>
        <Button
          type="button"
          variant="link"
          size="sm"
          disabled={pending}
          onClick={onBack}
        >
          Entrar con otro usuario
        </Button>
      </div>
    </form>
  );
}
