"use client";

import { useRef, useState, useTransition } from "react";
import { ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ConfirmActionButton } from "@/components/settings/confirm-action-button";
import { SettingGroup, SettingRow } from "@/components/settings/setting-rows";
import {
  generateDeviceCredentialAction,
  revokeDeviceCredentialAction,
  updateDeviceLockAction,
} from "@/lib/actions/settings";
import type { DeviceLock } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/unsaved-changes";
import { Notice } from "@/components/ui/notice";

interface DeviceLockFormProps {
  initialDeviceLock: DeviceLock;
}

// admin, own clinic — restringe solo a los profesionales (ver
// enforceDeviceLock en el backend); admin y recepción nunca se ven
// afectados. El token generado se muestra una sola vez: solo su hash se
// guarda, así que si se pierde el enlace no queda otra que generar uno
// nuevo (lo que además revoca el anterior).
export function DeviceLockForm({ initialDeviceLock }: DeviceLockFormProps) {
  const [deviceLock, setDeviceLock] = useState(initialDeviceLock);
  // Lo marcado en la casilla, que no se aplica hasta pulsar «Guardar» (el
  // criterio de toda la página de Configuración: nada se guarda solo).
  const [enabled, setEnabled] = useState(initialDeviceLock.enabled);
  const changed = enabled !== deviceLock.enabled;
  useUnsavedChangesWarning(changed);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  // `pending` tarda un render en llegar: un doble clic rápido en "Generar
  // nueva credencial" lanzaba dos generaciones seguidas, y solo la última
  // queda vigente — cualquier enlace copiado de la primera ya no valía. Esta
  // marca (síncrona) deja pasar una sola acción de cada vez.
  const inFlightRef = useRef(false);

  function runOnce(task: () => Promise<void>) {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    startTransition(async () => {
      try {
        await task();
      } finally {
        inFlightRef.current = false;
      }
    });
  }

  const installLink =
    newToken && typeof window !== "undefined"
      ? `${window.location.origin}/device-auth?t=${newToken}`
      : null;

  function saveEnabled() {
    setError(null);
    runOnce(async () => {
      const state = await updateDeviceLockAction(enabled);
      if (state.error) setError(state.error);
      if (state.deviceLock) {
        setDeviceLock(state.deviceLock);
        setEnabled(state.deviceLock.enabled);
      }
    });
  }

  function generate() {
    setError(null);
    setCopied(false);
    runOnce(async () => {
      const state = await generateDeviceCredentialAction();
      if (state.error) {
        setError(state.error);
        return;
      }
      if (state.token) setNewToken(state.token);
      if (state.deviceLock) setDeviceLock(state.deviceLock);
    });
  }

  async function revoke(): Promise<{ error?: string }> {
    setError(null);
    setNewToken(null);
    const state = await revokeDeviceCredentialAction();
    if (state.error) return { error: state.error };
    if (state.deviceLock) setDeviceLock(state.deviceLock);
    return {};
  }

  async function copyLink() {
    if (!installLink) return;
    await navigator.clipboard.writeText(installLink);
    setCopied(true);
  }

  return (
    <div className="space-y-4">
      <SettingGroup>
        <SettingRow
          htmlFor="deviceLockEnabled"
          title="Restringir a dispositivos autorizados"
          description="Los profesionales solo podrán iniciar sesión desde un ordenador donde se haya instalado la credencial de esta clínica."
          descriptionId="deviceLockEnabled-hint"
          control={
            <Switch
              id="deviceLockEnabled"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              disabled={pending}
              aria-describedby="deviceLockEnabled-hint"
            />
          }
        >
          {changed && (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={saveEnabled} disabled={pending}>
                {pending ? "Guardando..." : "Guardar"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEnabled(deviceLock.enabled)}
                disabled={pending}
              >
                Cancelar
              </Button>
              <p className="text-sm text-muted-foreground">
                {enabled
                  ? "Al guardar, los profesionales solo podrán entrar desde los ordenadores autorizados."
                  : "Al guardar, los profesionales podrán entrar desde cualquier ordenador."}
              </p>
            </div>
          )}
        </SettingRow>
        <SettingRow
          title="Credencial de la clínica"
          description={
            deviceLock.hasCredential
              ? "Hay una credencial activa. Generar una nueva desautoriza al instante todos los ordenadores instalados con la anterior. Revocarla los desautoriza sin dar otra a cambio: con la restricción activada, ningún profesional podrá entrar hasta que generes una."
              : "Genera una credencial y abre el enlace de instalación una vez en cada ordenador de la clínica."
          }
          control={
            <>
              <Button
                type="button"
                variant="outline"
                onClick={generate}
                disabled={pending}
              >
                {deviceLock.hasCredential
                  ? "Generar nueva credencial"
                  : "Generar credencial"}
              </Button>
              {deviceLock.hasCredential && (
                <ConfirmActionButton
                  label="Revocar"
                  accessibleLabel="Revocar la credencial"
                  title="¿Revocar la credencial?"
                  description={
                    deviceLock.enabled
                      ? "Todos los ordenadores instalados dejan de estar autorizados y, hasta que generes otra, ningún profesional podrá iniciar sesión."
                      : "Todos los ordenadores instalados dejan de estar autorizados. Si activas la restricción, tendrás que generar otra."
                  }
                  confirm="Revocar"
                  done="Credencial revocada."
                  destructive
                  onConfirm={revoke}
                />
              )}
            </>
          }
        />
      </SettingGroup>

      {deviceLock.enabled && !deviceLock.hasCredential && (
        <Notice tone="warning">
          <p>
            Activado pero sin credencial generada todavía — hasta que generes
            una, ningún profesional podrá iniciar sesión. Genera una credencial
            arriba.
          </p>
        </Notice>
      )}

      {installLink && (
        <div className="space-y-2 rounded-md border bg-muted/50 p-3">
          <p className="text-sm font-medium">
            Enlace de instalación (solo se muestra ahora)
          </p>
          <p className="text-xs text-muted-foreground">
            Ábrelo una vez en cada ordenador autorizado de la clínica. No lo
            compartas por un canal que no sea de confianza — cualquiera que lo
            abra deja ese ordenador autorizado.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded bg-background p-2 text-xs">
              {installLink}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={copyLink}
            >
              <ClipboardDocumentIcon data-icon="inline-start" />
              {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
