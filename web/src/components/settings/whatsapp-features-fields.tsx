"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import type { WhatsappBookingSettings } from "@/lib/types";

type Features = WhatsappBookingSettings["features"];

const days = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];

// Las franjas solo se ven si se marca la opción. Ocultas se siguen
// enviando, para no perder las que ya había al guardar.
export function WhatsappHoursFields({ features }: { features: Features }) {
  const [restrict, setRestrict] = useState(features.restrictHours);
  const [hours, setHours] = useState(
    features.hours.map((range, index) => ({ ...range, id: String(index) })),
  );
  return (
    <div className="grid gap-3">
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          name="restrictHours"
          defaultChecked={features.restrictHours}
          onChange={(event) => setRestrict(event.target.checked)}
        />{" "}
        Ofrecer solo unas franjas dentro de la agenda
      </label>
      <div hidden={!restrict} className="grid gap-3">
        {hours.map((range) => (
          <div className="grid gap-2 rounded-md border p-3" key={range.id}>
            <input type="hidden" name="rangeId" value={range.id} />
            <Label htmlFor={`weekday-${range.id}`}>Día</Label>
            <NativeSelect
              id={`weekday-${range.id}`}
              name={`weekday-${range.id}`}
              defaultValue={range.weekday}
              className="w-auto"
            >
              {days.map((day, index) => (
                <option key={day} value={index}>
                  {day}
                </option>
              ))}
            </NativeSelect>
            <Label htmlFor={`start-${range.id}`}>Inicio</Label>
            <Input
              id={`start-${range.id}`}
              name={`start-${range.id}`}
              type="time"
              required={restrict}
              defaultValue={range.start}
            />
            <Label htmlFor={`end-${range.id}`}>Fin</Label>
            <Input
              id={`end-${range.id}`}
              name={`end-${range.id}`}
              type="time"
              required={restrict}
              defaultValue={range.end}
            />
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={() =>
                setHours((rows) => rows.filter((row) => row.id !== range.id))
              }
            >
              Quitar franja
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          className="w-fit"
          disabled={hours.length >= 28}
          onClick={() =>
            setHours((rows) => [
              ...rows,
              {
                id: crypto.randomUUID(),
                weekday: 0,
                start: "09:00",
                end: "14:00",
              },
            ])
          }
        >
          Añadir franja
        </Button>
      </div>
    </div>
  );
}

// Saludo y contacto de recepción. El teléfono y el horario son los de la
// clínica; cambiarlos para WhatsApp hay que marcarlo expresamente.
export function WhatsappMessageFields({
  features,
  clinicContact,
}: {
  features: Features;
  clinicContact: { phone: string; hours: string };
}) {
  const [ownPhone, setOwnPhone] = useState(features.receptionPhone !== "");
  const [ownHours, setOwnHours] = useState(!!features.customReceptionHours);
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="welcome">Saludo</Label>
        <Textarea
          id="welcome"
          name="welcome"
          maxLength={300}
          defaultValue={features.welcome}
        />
      </div>
      <div className="grid gap-2">
        <p className="text-sm font-medium">Teléfono de recepción</p>
        <p className="text-sm text-muted-foreground">
          {clinicContact.phone
            ? `El de la clínica: ${clinicContact.phone}.`
            : "La clínica no tiene teléfono en Datos de la clínica."}
        </p>
        <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            name="ownReceptionPhone"
            defaultChecked={ownPhone}
            onChange={(event) => setOwnPhone(event.target.checked)}
          />{" "}
          Dar otro teléfono en WhatsApp
        </label>
        <div hidden={!ownPhone} className="grid gap-2">
          <Label htmlFor="receptionPhone">Teléfono para WhatsApp</Label>
          <Input
            id="receptionPhone"
            name="receptionPhone"
            type="tel"
            maxLength={40}
            defaultValue={features.receptionPhone}
          />
        </div>
      </div>
      <div className="grid gap-2">
        <p className="text-sm font-medium">Horario de atención</p>
        <p className="text-sm text-muted-foreground">
          {clinicContact.hours
            ? `El de la clínica: ${clinicContact.hours}.`
            : "La clínica no tiene horario."}{" "}
          <a href="#schedule" className="text-primary underline">
            Cambiar el horario
          </a>
        </p>
        <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            name="customReceptionHours"
            defaultChecked={ownHours}
            onChange={(event) => setOwnHours(event.target.checked)}
          />{" "}
          Dar otro horario en WhatsApp
        </label>
        <div hidden={!ownHours} className="grid gap-2">
          <Label htmlFor="receptionHours">Horario para WhatsApp</Label>
          <Input
            id="receptionHours"
            name="receptionHours"
            maxLength={160}
            defaultValue={features.receptionHours}
          />
        </div>
      </div>
    </div>
  );
}

// Con 0 horas no hay recordatorio y no se piden los datos de la plantilla.
export function WhatsappReminderFields({ features }: { features: Features }) {
  const [hours, setHours] = useState(features.reminderHours);
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="reminderHours">
          Recordatorio al paciente (horas antes)
        </Label>
        <Input
          id="reminderHours"
          name="reminderHours"
          type="number"
          min={0}
          max={168}
          required
          defaultValue={features.reminderHours}
          onChange={(event) => setHours(Number(event.target.value))}
        />
        <p className="text-xs text-muted-foreground">
          Con 0 no se envían recordatorios.
        </p>
      </div>
      <div hidden={!(hours > 0)} className="grid gap-2">
        <Label htmlFor="reminderTemplateName">Plantilla de Meta</Label>
        <Input
          id="reminderTemplateName"
          name="reminderTemplateName"
          maxLength={128}
          pattern="[a-z][a-z0-9_]{0,127}"
          defaultValue={features.reminderTemplateName}
        />
        <Label htmlFor="reminderTemplateLanguage">Idioma de la plantilla</Label>
        <Input
          id="reminderTemplateLanguage"
          name="reminderTemplateLanguage"
          maxLength={6}
          pattern="[a-z]{2,3}(_[A-Z]{2})?"
          placeholder="es_ES"
          defaultValue={features.reminderTemplateLanguage}
        />
        <p className="text-xs text-muted-foreground">
          La plantilla de esta clínica en Meta, con su nombre e idioma. Sin
          ellos no se envían recordatorios.
        </p>
      </div>
    </div>
  );
}
