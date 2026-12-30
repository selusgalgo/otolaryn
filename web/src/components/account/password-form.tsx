"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import {
  updatePasswordAction,
  type PasswordFormState,
} from "@/lib/actions/account";
import { keepValuesOnSubmit } from "@/lib/form-submit";

const initialState: PasswordFormState = {};

export function PasswordForm() {
  const [state, formAction, pending] = useActionState(
    updatePasswordAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state.success]);

  return (
    <form
      ref={formRef}
      onSubmit={keepValuesOnSubmit(formAction)}
      className="grid max-w-sm gap-4"
    >
      <div className="space-y-2">
        <Label htmlFor="currentPassword">Contraseña actual</Label>
        <PasswordInput
          id="currentPassword"
          name="currentPassword"
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="newPassword">Contraseña nueva</Label>
        <PasswordInput
          id="newPassword"
          name="newPassword"
          isNew
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirmar contraseña nueva</Label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          isNew
          hint={false}
          required
          disabled={pending}
        />
      </div>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      {state.success && (
        <p className="text-sm text-success">Contraseña actualizada.</p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Cambiar contraseña"}
      </Button>
    </form>
  );
}
