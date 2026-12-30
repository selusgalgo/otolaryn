"use client";

import { useActionState, useId } from "react";
import Link from "next/link";
import {
  WhatsappHoursFields,
  WhatsappMessageFields,
  WhatsappReminderFields,
} from "./whatsapp-features-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SettingGroup, SettingRow } from "./setting-rows";
import { settingsHref } from "./settings-sections";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { useSavedFormGuard } from "@/lib/unsaved-changes";
import type { AppUser, WhatsappBookingSettings } from "@/lib/types";

type State = { error?: string; success?: boolean };
type Action = (state: State, data: FormData) => Promise<State>;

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
  // Los interruptores se unen a su título por id: propio de cada formulario,
  // para que dos en la misma página no se pisen.
  const uid = useId();
  const guard = useSavedFormGuard(state.success ? state : null);
  const clinicContact = settings.clinicContact ?? { phone: "", hours: "" };
  return (
    <form
      {...guard.formProps}
      onSubmit={keepValuesOnSubmit(submit)}
      className="grid max-w-2xl gap-6"
    >
      <div className="grid gap-6" inert={pending}>
        <SettingGroup title="Reservas">
          <SettingRow
            htmlFor={`${uid}-clinicEnabled`}
            title="Permitir reservas por WhatsApp"
            description={
              canOpen || settings.clinicEnabled
                ? "Los pacientes pueden pedir cita escribiendo al WhatsApp de la clínica."
                : "Se puede activar cuando la cuenta esté conectada y activa. Mientras, puedes dejar preparadas las reglas."
            }
            descriptionId={`${uid}-clinicEnabled-hint`}
            control={
              <Switch
                id={`${uid}-clinicEnabled`}
                name="clinicEnabled"
                defaultChecked={settings.clinicEnabled}
                disabled={!canOpen && !settings.clinicEnabled}
                aria-describedby={`${uid}-clinicEnabled-hint`}
              />
            }
          />
          <SettingRow
            htmlFor={`${uid}-askReason`}
            title="Preguntar el motivo de la consulta"
            control={
              <Switch
                id={`${uid}-askReason`}
                name="askReason"
                defaultChecked={settings.askReason}
              />
            }
          />
          <SettingRow
            htmlFor="horizonDays"
            title="Ofrecer citas hasta (días)"
            control={
              <Input
                id="horizonDays"
                name="horizonDays"
                type="number"
                min={1}
                max={90}
                className="w-24"
                defaultValue={settings.horizonDays}
                required
              />
            }
          />
          <SettingRow
            htmlFor="leadMinutes"
            title="Antelación mínima (minutos)"
            control={
              <Input
                id="leadMinutes"
                name="leadMinutes"
                type="number"
                min={0}
                max={10080}
                className="w-24"
                defaultValue={settings.leadMinutes}
                required
              />
            }
          />
          <div className="px-4 py-3">
            <fieldset className="space-y-2">
              <legend className="float-left w-full text-sm font-medium">
                Profesionales disponibles
              </legend>
              <p className="clear-both text-sm text-muted-foreground">
                La conexión técnica también debe autorizar a los profesionales
                seleccionados.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {practitioners.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="practitionerIds"
                      value={p.id}
                      defaultChecked={settings.practitionerIds.includes(p.id)}
                      className="size-4 accent-primary"
                    />{" "}
                    {p.firstName} {p.lastName}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <SettingRow
            title="Tipos de cita"
            description={
              <>
                Se configuran en{" "}
                {/* Antes era un ancla (#appointments) que en esta página no
                    llevaba a ningún sitio. */}
                <Link
                  href={`${settingsHref("appointments")}#appointment-types`}
                  className="text-primary underline"
                >
                  Tipos de cita
                </Link>
                , el mismo catálogo que usa la Agenda. WhatsApp ofrece los
                marcados con «Se reserva por WhatsApp».
              </>
            }
          />
          <WhatsappHoursFields features={settings.features} />
          <SettingRow
            htmlFor={`${uid}-notifyReception`}
            title="Mostrar en la agenda de recepción las reservas, cambios y cancelaciones por WhatsApp"
            control={
              <Switch
                id={`${uid}-notifyReception`}
                name="notifyReception"
                defaultChecked={settings.features.notifyReception}
              />
            }
          />
        </SettingGroup>

        <SettingGroup title="Cancelaciones y cambios">
          <SettingRow
            htmlFor={`${uid}-cancellationEnabled`}
            title="Permitir cancelar citas reservadas por WhatsApp"
            control={
              <Switch
                id={`${uid}-cancellationEnabled`}
                name="cancellationEnabled"
                defaultChecked={settings.cancellationEnabled}
              />
            }
          />
          <SettingRow
            htmlFor={`${uid}-reschedule`}
            title="Permitir cambiar citas por WhatsApp"
            control={
              <Switch
                id={`${uid}-reschedule`}
                name="reschedule"
                defaultChecked={settings.features.reschedule}
              />
            }
          />
          <SettingRow
            htmlFor="cancellationNoticeHours"
            title="Antelación para cancelar o cambiar (horas)"
            description="Con 0 se puede hasta el inicio de la cita. Fuera de plazo, se indica al paciente que contacte con recepción."
            control={
              <Input
                id="cancellationNoticeHours"
                name="cancellationNoticeHours"
                type="number"
                min={0}
                max={168}
                className="w-24"
                defaultValue={settings.cancellationNoticeHours}
                required
              />
            }
          />
        </SettingGroup>

        <SettingGroup title="Mensajes">
          <WhatsappMessageFields
            features={settings.features}
            clinicContact={clinicContact}
          />
        </SettingGroup>

        <SettingGroup title="Recordatorios">
          <WhatsappReminderFields features={settings.features} />
        </SettingGroup>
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
