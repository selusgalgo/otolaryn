"use client";

import { useActionState } from "react";
import {
  WhatsappHoursFields,
  WhatsappMessageFields,
  WhatsappReminderFields,
} from "./whatsapp-features-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { useSavedFormGuard } from "@/lib/unsaved-changes";
import type { AppUser, WhatsappBookingSettings } from "@/lib/types";

type State = { error?: string; success?: boolean };
type Action = (state: State, data: FormData) => Promise<State>;

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="grid gap-4 border-t pt-4 first:border-t-0 first:pt-0">
      <legend className="float-left mb-1 w-full font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}

// «Configurar citas» de WhatsApp, por bloques y con un solo «Guardar». Las
// reglas se pueden preparar sin conexión; abrir las reservas, no (`canOpen`).
export function WhatsappBookingForm({
  action,
  settings,
  practitioners,
  canOpen,
}: {
  action: Action;
  settings: WhatsappBookingSettings;
  practitioners: AppUser[];
  canOpen: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const guard = useSavedFormGuard(state.success ? state : null);
  const clinicContact = settings.clinicContact ?? { phone: "", hours: "" };
  return (
    <form
      {...guard.formProps}
      onSubmit={keepValuesOnSubmit(submit)}
      className="grid max-w-lg gap-6"
    >
      <div className="grid gap-6" inert={pending}>
        <Block title="Reservas">
          <div className="grid gap-1">
            <label className="flex gap-2 text-sm">
              <input
                type="checkbox"
                name="clinicEnabled"
                defaultChecked={settings.clinicEnabled}
                disabled={!canOpen && !settings.clinicEnabled}
                aria-describedby="clinicEnabled-hint"
              />{" "}
              Permitir reservas por WhatsApp
            </label>
            <p
              id="clinicEnabled-hint"
              className="text-xs text-muted-foreground"
            >
              {canOpen || settings.clinicEnabled
                ? "Los pacientes pueden pedir cita escribiendo al WhatsApp de la clínica."
                : "Se puede activar cuando la cuenta esté conectada y activa. Mientras, puedes dejar preparadas las reglas."}
            </p>
          </div>
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              name="askReason"
              defaultChecked={settings.askReason}
            />{" "}
            Preguntar el motivo de la consulta
          </label>
          <div>
            <Label htmlFor="horizonDays">Ofrecer citas hasta (días)</Label>
            <Input
              id="horizonDays"
              name="horizonDays"
              type="number"
              min={1}
              max={90}
              defaultValue={settings.horizonDays}
              required
            />
          </div>
          <div>
            <Label htmlFor="leadMinutes">Antelación mínima (minutos)</Label>
            <Input
              id="leadMinutes"
              name="leadMinutes"
              type="number"
              min={0}
              max={10080}
              defaultValue={settings.leadMinutes}
              required
            />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">
              Profesionales disponibles
            </legend>
            <p className="text-xs text-muted-foreground">
              La conexión técnica también debe autorizar a los profesionales
              seleccionados.
            </p>
            {practitioners.map((p) => (
              <label key={p.id} className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  name="practitionerIds"
                  value={p.id}
                  defaultChecked={settings.practitionerIds.includes(p.id)}
                />{" "}
                {p.firstName} {p.lastName}
              </label>
            ))}
          </fieldset>
          <p className="text-sm text-muted-foreground">
            Los tipos de cita se configuran en{" "}
            <a href="#appointments" className="text-primary underline">
              Tipos de cita
            </a>
            , el mismo catálogo que usa la Agenda. WhatsApp ofrece los marcados
            con «Se reserva por WhatsApp».
          </p>
          <WhatsappHoursFields features={settings.features} />
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              name="notifyReception"
              defaultChecked={settings.features.notifyReception}
            />{" "}
            Mostrar en la agenda de recepción las reservas, cambios y
            cancelaciones por WhatsApp
          </label>
        </Block>

        <Block title="Cancelaciones y cambios">
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              name="cancellationEnabled"
              defaultChecked={settings.cancellationEnabled}
            />
            Permitir cancelar citas reservadas por WhatsApp
          </label>
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              name="reschedule"
              defaultChecked={settings.features.reschedule}
            />{" "}
            Permitir cambiar citas por WhatsApp
          </label>
          <div>
            <Label htmlFor="cancellationNoticeHours">
              Antelación para cancelar o cambiar (horas)
            </Label>
            <Input
              id="cancellationNoticeHours"
              name="cancellationNoticeHours"
              type="number"
              min={0}
              max={168}
              defaultValue={settings.cancellationNoticeHours}
              required
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Con 0 se puede hasta el inicio de la cita. Fuera de plazo, se
              indica al paciente que contacte con recepción.
            </p>
          </div>
        </Block>

        <Block title="Mensajes">
          <WhatsappMessageFields
            features={settings.features}
            clinicContact={clinicContact}
          />
        </Block>

        <Block title="Recordatorios">
          <WhatsappReminderFields features={settings.features} />
        </Block>
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.success && (
        <p role="status" className="text-sm text-success">
          Guardado.
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}

export function WhatsappPlatformForm({
  action,
  enabled,
}: {
  action: Action;
  enabled: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form onSubmit={keepValuesOnSubmit(submit)} className="grid gap-4">
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          name="platformEnabled"
          defaultChecked={enabled}
          disabled={pending}
        />{" "}
        Habilitar reservas por WhatsApp para esta clínica
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.success && (
        <p role="status" className="text-sm text-success">
          Guardado.
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}
