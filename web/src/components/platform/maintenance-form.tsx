"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateMaintenanceAction } from "@/lib/actions/maintenance";
import {
  MAINTENANCE_MODE_LABELS,
  MAINTENANCE_MODES,
  type MaintenanceMode,
  type MaintenanceState,
} from "@/lib/maintenance";

type Clinic = { id: string; name: string };

const MODE_HELP: Record<MaintenanceMode, string> = {
  normal: "Sin avisos. Las clínicas trabajan con normalidad.",
  notice:
    "Muestra un aviso en la parte superior sin bloquear nada. Útil para anunciar un mantenimiento programado.",
  read_only:
    "Las clínicas pueden consultar pacientes, historias y agenda, pero no guardar cambios.",
  maintenance:
    "Las clínicas solo ven la pantalla de mantenimiento. No pueden consultar ni modificar nada.",
};

// <input type="datetime-local"> trabaja en la hora local del navegador.
function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function MaintenanceForm({
  state,
  clinics,
}: {
  state: MaintenanceState;
  clinics: Clinic[] | null;
}) {
  const router = useRouter();
  // Revisión con la que se abrió el formulario (o la del último guardado):
  // si alguien cambia el estado entretanto, la API lo rechaza en lugar de
  // pisarlo con lo que hay en pantalla.
  const [revision, setRevision] = useState(state.revision);
  const [mode, setMode] = useState<MaintenanceMode>(state.mode);
  const [title, setTitle] = useState(state.title);
  const [message, setMessage] = useState(state.message);
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<"all" | "selected">(
    state.tenantIds.length > 0 ? "selected" : "all",
  );
  const [tenantIds, setTenantIds] = useState<string[]>(state.tenantIds);
  const [nextUpdateAt, setNextUpdateAt] = useState(
    toLocalInput(state.nextUpdateAt),
  );
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const normal = mode === "normal";
  const restrictive = mode === "read_only" || mode === "maintenance";
  const selected = !normal && scope === "selected" ? tenantIds : [];
  const clinicName = new Map((clinics ?? []).map((c) => [c.id, c.name]));
  const scopeText =
    selected.length === 0
      ? "todas las clínicas"
      : selected.length === 1
        ? (clinicName.get(selected[0]) ?? "1 clínica")
        : `${selected.length} clínicas seleccionadas`;

  function toggleClinic(id: string, checked: boolean) {
    setTenantIds((current) =>
      checked
        ? [...new Set([...current, id])]
        : current.filter((item) => item !== id),
    );
  }

  function review(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setResult(null);
    if (!normal && scope === "selected" && tenantIds.length === 0) {
      setError("Selecciona al menos una clínica o aplica el cambio a todas.");
      return;
    }
    if (reason.trim().length < 8) {
      setError("Describe el motivo interno con al menos 8 caracteres.");
      return;
    }
    setConfirming(true);
  }

  function apply() {
    startTransition(async () => {
      const response = await updateMaintenanceAction({
        revision,
        mode,
        title: title.trim(),
        message: message.trim(),
        reason: reason.trim(),
        tenantIds: selected,
        nextUpdateAt:
          !normal && nextUpdateAt ? new Date(nextUpdateAt).toISOString() : null,
      });
      setConfirming(false);
      if (response.error) {
        setError(response.error);
        return;
      }
      if (response.state) setRevision(response.state.revision);
      setReason("");
      setResult(
        normal
          ? "Servicio restablecido. Las clínicas lo verán en menos de un minuto, sin recargar."
          : "Estado actualizado. Las pantallas abiertas lo recibirán en menos de un minuto.",
      );
      router.refresh();
    });
  }

  return (
    <form onSubmit={review} className="grid gap-5">
      {error && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {result && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {result}
        </p>
      )}

      <fieldset disabled={pending} className="grid gap-5 disabled:opacity-60">
        <div className="space-y-2">
          <Label htmlFor="maintenance-mode">Modo de servicio</Label>
          <select
            id="maintenance-mode"
            value={mode}
            onChange={(event) => setMode(event.target.value as MaintenanceMode)}
            className="h-10 w-full max-w-sm rounded-md border border-input bg-background px-3 text-sm"
          >
            {MAINTENANCE_MODES.map((value) => (
              <option key={value} value={value}>
                {MAINTENANCE_MODE_LABELS[value]}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{MODE_HELP[mode]}</p>
        </div>

        {!normal && (
          <div className="grid gap-4 md:grid-cols-12">
            <div className="space-y-2 md:col-span-12">
              <Label htmlFor="maintenance-title">Título visible</Label>
              <Input
                id="maintenance-title"
                required
                maxLength={160}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Mantenimiento programado"
              />
            </div>
            <div className="space-y-2 md:col-span-12">
              <Label htmlFor="maintenance-message">Aviso a las clínicas</Label>
              <Textarea
                id="maintenance-message"
                required
                rows={3}
                maxLength={4000}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Explica qué pasa, qué pueden hacer y cuándo volverá todo a la normalidad."
              />
            </div>
            <div className="space-y-2 md:col-span-6">
              <Label htmlFor="maintenance-next">
                Próxima actualización del aviso
              </Label>
              <Input
                id="maintenance-next"
                type="datetime-local"
                value={nextUpdateAt}
                onChange={(event) => setNextUpdateAt(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Opcional. No reabre el servicio: la reapertura es siempre
                manual.
              </p>
            </div>
            <div className="space-y-2 md:col-span-6">
              <Label htmlFor="maintenance-scope">Clínicas</Label>
              <select
                id="maintenance-scope"
                value={scope}
                onChange={(event) =>
                  setScope(event.target.value as "all" | "selected")
                }
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="all">Todas las clínicas</option>
                <option value="selected" disabled={!clinics}>
                  Seleccionar clínicas
                </option>
              </select>
              {!clinics && (
                <p className="text-xs text-muted-foreground">
                  No se ha podido cargar la lista de clínicas (¿base de datos no
                  disponible?). Solo se puede aplicar a todas.
                </p>
              )}
            </div>
            {scope === "selected" && clinics && (
              <fieldset className="grid max-h-60 gap-2 overflow-y-auto rounded-md border p-3 md:col-span-12">
                <legend className="px-1 text-xs font-medium">
                  Clínicas afectadas
                </legend>
                {clinics.map((clinic) => (
                  <label
                    key={clinic.id}
                    className="flex items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={tenantIds.includes(clinic.id)}
                      onChange={(event) =>
                        toggleClinic(clinic.id, event.target.checked)
                      }
                    />
                    {clinic.name}
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="maintenance-reason">Motivo interno del cambio</Label>
          <Textarea
            id="maintenance-reason"
            required
            minLength={8}
            maxLength={2000}
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Qué se va a hacer o qué se ha comprobado antes de reabrir."
          />
          <p className="text-xs text-muted-foreground">
            Queda en el historial con tu nombre. Las clínicas no lo ven.
          </p>
        </div>

        {restrictive && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            La superadministración, el inicio de sesión y las copias de
            seguridad siguen disponibles. Los mensajes de WhatsApp que lleguen
            mientras tanto los reintenta Meta más tarde. Las operaciones que ya
            estén en curso pueden terminar.
          </p>
        )}

        {!normal && (
          <div className="rounded-md border bg-muted/40 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Vista previa del aviso
            </p>
            <strong className="mt-1 block text-sm">
              {title || "Título del aviso"}
            </strong>
            <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
              {message || "Mensaje para las clínicas"}
            </p>
          </div>
        )}

        <div className="flex justify-end">
          <Button type="submit">
            {normal ? "Restablecer servicio" : "Revisar y aplicar"}
          </Button>
        </div>
      </fieldset>

      <Dialog
        open={confirming}
        onOpenChange={(open) => !pending && setConfirming(open)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Revisar cambio de servicio</DialogTitle>
            <DialogDescription>
              {MAINTENANCE_MODE_LABELS[mode]} para {scopeText}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {!normal && (
              <div className="rounded-md border bg-muted/40 p-3">
                <strong>{title}</strong>
                <p className="mt-1 whitespace-pre-wrap">{message}</p>
              </div>
            )}
            <p>
              {normal
                ? "Se retirará el aviso y las clínicas volverán a trabajar con normalidad."
                : restrictive
                  ? mode === "maintenance"
                    ? "Las clínicas afectadas dejarán de poder usar la aplicación hasta que restablezcas el servicio a mano."
                    : "Las clínicas afectadas no podrán guardar cambios hasta que restablezcas el servicio a mano."
                  : "El aviso se mostrará sin bloquear nada."}
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={pending} onClick={apply}>
              {pending
                ? "Aplicando…"
                : normal
                  ? "Restablecer servicio"
                  : "Aplicar cambio"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
