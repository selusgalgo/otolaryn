"use client";

import { useState, type ComponentProps } from "react";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Lo mínimo que acepta la API (LoginDto, CreateUserDto, UpdatePasswordDto).
export const PASSWORD_MIN = 8;
export const PASSWORD_HINT = `Al menos ${PASSWORD_MIN} caracteres.`;

// Un campo de contraseña con su ojo para verla. Con `isNew` (elegir una, no
// escribir la que ya se tiene) dice debajo el mínimo y lo exige.
export function PasswordInput({
  id,
  isNew = false,
  hint = isNew,
  className,
  disabled,
  ...props
}: Omit<ComponentProps<"input">, "type" | "id"> & {
  id: string;
  isNew?: boolean;
  // En «Confirmar contraseña» el mínimo ya está dicho justo encima.
  hint?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeSlashIcon : EyeIcon;
  return (
    <>
      <div className="relative">
        <Input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete={isNew ? "new-password" : "current-password"}
          minLength={isNew ? PASSWORD_MIN : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          disabled={disabled}
          className={cn("pr-10", className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShown((current) => !current)}
          disabled={disabled}
          aria-label={shown ? "Ocultar contraseña" : "Mostrar contraseña"}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        >
          <Icon className="size-4" />
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {PASSWORD_HINT}
        </p>
      )}
    </>
  );
}
