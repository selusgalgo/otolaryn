"use client";

import { ShieldCheckIcon } from "@heroicons/react/24/outline";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Notice } from "@/components/ui/notice";
import {
  disableTwoFactorAction,
  enableTwoFactorAction,
  forgetTrustedDevicesAction,
  renewRecoveryCodesAction,
  startTwoFactorAction,
} from "@/lib/actions/two-factor";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import type { TwoFactorStatus } from "@/lib/types";

type Step =
  | { name: "status" }
  | { name: "password" }
  | { name: "scan"; secret: string; otpauthUri: string }
  | { name: "codes"; codes: string[] }
  | { name: "renew" }
  | { name: "disable" };

// Con menos, se avisa de que conviene sacar otros.
const FEW_CODES = 3;

// La verificación en dos pasos de uno mismo: activarla con la app del móvil,
// guardar los códigos de recuperación y desactivarla.
export function TwoFactorCard({
  status,
  title = "Verificación en dos pasos",
}: {
  status: TwoFactorStatus;
  title?: string;
}) {
  const [step, setStep] = useState<Step>({ name: "status" });
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  // Al cambiar de paso, el foco va a su primer campo (o a su título): si no,
  // con el teclado se volvía al principio de la página.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const body = bodyRef.current;
    // Con el QR, a la explicación: el campo queda debajo y la pantalla saltaría.
    const input =
      step.name === "scan" ? null : body?.querySelector<HTMLElement>("input");
    (input ?? body)?.focus();
  }, [step.name]);

  function go(next: Step, note: string | null = null) {
    setError(null);
    setMessage(note);
    setStep(next);
  }

  function submit(
    action: (formData: FormData) => Promise<{ error?: string } | void>,
  ) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      setError(null);
      startTransition(async () => {
        const result = await action(formData);
        if (result?.error) setError(result.error);
      });
    };
  }

  const field = (formData: FormData, name: string) =>
    String(formData.get(name) ?? "");

  return (
    <Card id="dos-pasos" className="scroll-mt-4">
      <CardHeader>
        <CardTitle icon={ShieldCheckIcon} accent="blue" className="text-base">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div
          ref={bodyRef}
          tabIndex={-1}
          className="space-y-4 text-sm outline-none"
        >
          {message && (
            <p role="status" className="text-success">
              {message}
            </p>
          )}

          {step.name === "status" && !status.enabled && (
            <>
              <p className="text-muted-foreground">
                Además de la contraseña, al entrar te pedirá un código que
                cambia cada 30 segundos en tu móvil. Así, aunque alguien
                averigüe tu contraseña, no podrá entrar.
              </p>
              <Button onClick={() => go({ name: "password" })}>Activar</Button>
            </>
          )}

          {step.name === "status" && status.enabled && (
            <>
              <p>
                <span className="font-medium">Activada</span>
                {status.enabledAt &&
                  ` desde el ${formatInClinicTimeZone(status.enabledAt, { dateStyle: "long" })}`}
                . Al entrar te pide el código de tu móvil.
              </p>
              {status.recoveryCodesLeft < FEW_CODES ? (
                <Notice
                  tone="warning"
                  title={
                    status.recoveryCodesLeft === 0
                      ? "No te quedan códigos de recuperación"
                      : status.recoveryCodesLeft === 1
                        ? "Te queda 1 código de recuperación"
                        : `Te quedan ${status.recoveryCodesLeft} códigos de recuperación`
                  }
                >
                  <p>
                    Saca otros: sin ellos no podrás entrar si pierdes el móvil.
                  </p>
                </Notice>
              ) : (
                <p className="text-muted-foreground">
                  Te quedan {status.recoveryCodesLeft} códigos de recuperación
                  por si pierdes el móvil.
                </p>
              )}
              {status.trustedDevices > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="text-muted-foreground">
                    {status.trustedDevices === 1
                      ? "1 equipo recordado no pide el código."
                      : `${status.trustedDevices} equipos recordados no piden el código.`}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => {
                      setError(null);
                      startTransition(async () => {
                        const result = await forgetTrustedDevicesAction();
                        if (result.error) setError(result.error);
                        else
                          setMessage(
                            "Hecho. Se volverá a pedir el código en todos los equipos.",
                          );
                      });
                    }}
                  >
                    Dejar de recordarlos
                  </Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => go({ name: "renew" })}>
                  Sacar códigos nuevos
                </Button>
                <Button
                  variant="outline"
                  onClick={() => go({ name: "disable" })}
                >
                  Desactivar
                </Button>
              </div>
            </>
          )}

          {step.name === "password" && (
            <StepForm
              title="Paso 1 de 3 · Confirma que eres tú"
              submitLabel="Continuar"
              pending={pending}
              onCancel={() => go({ name: "status" })}
              onSubmit={submit(async (formData) => {
                const result = await startTwoFactorAction(
                  field(formData, "password"),
                );
                if (result.data) go({ name: "scan", ...result.data });
                return result;
              })}
            >
              <PasswordField pending={pending} />
            </StepForm>
          )}

          {step.name === "scan" && (
            <StepForm
              title="Paso 2 de 3 · Añade Mederi a tu móvil"
              submitLabel="Activar"
              pending={pending}
              onCancel={() => go({ name: "status" })}
              onSubmit={submit(async (formData) => {
                const result = await enableTwoFactorAction(
                  field(formData, "code"),
                );
                if (result.data) go({ name: "codes", codes: result.data });
                return result;
              })}
            >
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  Instala en el móvil Google Authenticator o Microsoft
                  Authenticator, si no tienes ya una.
                </li>
                <li>En la aplicación, pulsa «+» y escanea este código.</li>
                <li>Escribe aquí abajo las 6 cifras que te muestra.</li>
              </ol>
              {/* Siempre sobre blanco: con el fondo oscuro no se escanea. */}
              <div className="w-fit rounded-lg border bg-white p-4">
                <QRCodeSVG
                  value={step.otpauthUri}
                  size={176}
                  title="Código QR para la aplicación de verificación"
                />
              </div>
              <details>
                <summary className="cursor-pointer text-primary">
                  No puedo escanearlo
                </summary>
                <p className="mt-2 text-muted-foreground">
                  En la aplicación, elige «Introducir clave» y escribe:
                </p>
                <p className="mt-1 font-mono break-all select-all">
                  {step.secret.match(/.{1,4}/g)?.join(" ")}
                </p>
              </details>
              <CodeField pending={pending} appOnly />
            </StepForm>
          )}

          {step.name === "codes" && (
            <RecoveryCodes
              codes={step.codes}
              onDone={() =>
                go(
                  { name: "status" },
                  "Listo. La próxima vez que entres te pedirá el código.",
                )
              }
            />
          )}

          {step.name === "renew" && (
            <StepForm
              title="Sacar códigos de recuperación nuevos"
              submitLabel="Sacar códigos nuevos"
              pending={pending}
              onCancel={() => go({ name: "status" })}
              onSubmit={submit(async (formData) => {
                const result = await renewRecoveryCodesAction(
                  field(formData, "code"),
                );
                if (result.data) go({ name: "codes", codes: result.data });
                return result;
              })}
            >
              <p className="text-muted-foreground">
                Los que tienes ahora dejarán de valer.
              </p>
              <CodeField pending={pending} />
            </StepForm>
          )}

          {step.name === "disable" && (
            <StepForm
              title="Desactivar la verificación en dos pasos"
              submitLabel="Desactivar"
              destructive
              pending={pending}
              onCancel={() => go({ name: "status" })}
              onSubmit={submit(async (formData) => {
                const result = await disableTwoFactorAction(
                  field(formData, "password"),
                  field(formData, "code"),
                );
                if (!result.error) {
                  go(
                    { name: "status" },
                    "Verificación en dos pasos desactivada.",
                  );
                }
                return result;
              })}
            >
              <p className="text-muted-foreground">
                Volverás a entrar solo con la contraseña.
              </p>
              <PasswordField pending={pending} />
              <CodeField pending={pending} />
            </StepForm>
          )}

          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function StepForm({
  title,
  submitLabel,
  destructive = false,
  pending,
  onCancel,
  onSubmit,
  children,
}: {
  title: string;
  submitLabel: string;
  destructive?: boolean;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-4">
      <p className="font-medium">{title}</p>
      {children}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={destructive ? "destructive" : "default"}
          disabled={pending}
        >
          {pending ? "Comprobando..." : submitLabel}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function PasswordField({ pending }: { pending: boolean }) {
  return (
    <div className="space-y-2">
      <Label htmlFor="twoFactorPassword">Tu contraseña</Label>
      <PasswordInput
        id="twoFactorPassword"
        name="password"
        required
        disabled={pending}
      />
    </div>
  );
}

function CodeField({
  pending,
  appOnly = false,
}: {
  pending: boolean;
  appOnly?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor="twoFactorCode">
        {appOnly ? "Código de 6 cifras" : "Código del móvil o de recuperación"}
      </Label>
      <Input
        id="twoFactorCode"
        name="code"
        inputMode={appOnly ? "numeric" : "text"}
        autoComplete="one-time-code"
        maxLength={appOnly ? 7 : 20}
        required
        disabled={pending}
      />
    </div>
  );
}

function RecoveryCodes({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);

  function download() {
    const text = [
      "Códigos de recuperación de Mederi",
      "Cada uno sirve una sola vez para entrar sin el móvil.",
      "",
      ...codes,
      "",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "mederi-codigos-de-recuperacion.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-md space-y-4">
      <p className="font-medium">Guarda tus códigos de recuperación</p>
      <Notice tone="warning" title="No se volverán a mostrar">
        <p>
          Si pierdes el móvil, son la forma de entrar. Cada uno sirve una sola
          vez. Imprímelos o guárdalos fuera de este ordenador.
        </p>
      </Notice>
      <ul className="grid grid-cols-1 gap-2 rounded-lg border p-4 font-mono sm:grid-cols-2">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={download}>
          Descargar
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(codes.join("\n"));
              setCopied(true);
            } catch {
              // Sin permiso para copiar: quedan a la vista y se descargan.
            }
          }}
        >
          {copied ? "Copiados" : "Copiar"}
        </Button>
        <Button type="button" onClick={onDone}>
          Ya los he guardado
        </Button>
      </div>
    </div>
  );
}
