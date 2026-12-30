"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { useChangeTime } from "@/components/appointments/use-change-time";
import { CreatePatientDialog } from "@/components/patients/create-patient-dialog";
import { PatientInsurance } from "@/components/patients/patient-insurance";
import { usePatientSearch } from "@/components/patients/use-patient-search";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  getNextAppointmentsAction,
  type NextAppointment,
} from "@/lib/actions/appointments";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { withHonorific } from "@/lib/doctor-name";
import type { InsuranceOption } from "@/lib/insurance-options";
import {
  newPatientFromQuery,
  patientIdentityLine,
} from "@/lib/patient-identity";
import type { PractitionerOption } from "@/lib/practitioners";

interface PatientSearchProps {
  practitioners: PractitionerOption[] | null;
  insuranceOptions?: InsuranceOption[];
  // Un profesional sin acceso a la Agenda busca la ficha, no da citas.
  canBook: boolean;
}

// La próxima cita de un paciente encontrado y, al lado, «Cambiar hora»: quien
// llama para moverla ya no obliga a abrir la ficha, buscar la cita y editarla.
function NextAppointmentLine({
  next,
  patientName,
  onChanged,
}: {
  next: NextAppointment;
  patientName: string;
  onChanged: () => void;
}) {
  const change = useChangeTime({
    appointmentId: next.id,
    patientName,
    onClosed: onChanged,
  });
  const when = formatInClinicTimeZone(next.scheduledAt, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-detail">
      <p>
        <span className="text-muted-foreground">Próxima cita:</span>{" "}
        <span className="font-medium">{when}</span>
        {next.practitionerName &&
          ` · ${withHonorific(next.practitionerName, next.practitionerHonorific)}`}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        // Sin «disabled»: perdería el foco y no volvería aquí al cerrar.
        aria-disabled={change.loading}
        aria-haspopup="dialog"
        aria-label={`Cambiar hora de la cita de ${patientName}`}
        onClick={change.open}
        className="h-11 sm:h-8"
      >
        {change.loading ? "Abriendo..." : "Cambiar hora"}
      </Button>
      {change.feedback}
    </div>
  );
}

function PatientSearch({
  practitioners,
  insuranceOptions,
  canBook,
}: PatientSearchProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const { results, searching, failed } = usePatientSearch(query);
  const text = query.trim();
  // La próxima cita de cada resultado, solo para quien lleva la Agenda. Llega
  // después que los nombres y, si no llega, no se enseña: no frena la búsqueda.
  const [next, setNext] = useState<Record<string, NextAppointment>>({});
  const [changes, setChanges] = useState(0);
  const ids = canBook && text ? results.map((p) => p.id).join(",") : "";
  useEffect(() => {
    if (!ids) {
      setNext({});
      return;
    }
    let cancelled = false;
    getNextAppointmentsAction(ids.split(",")).then(
      (found) => {
        if (!cancelled) setNext(found);
      },
      () => {
        if (!cancelled) setNext({});
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ids, changes]);
  const status = !text
    ? ""
    : searching
      ? "Buscando..."
      : failed
        ? "No se ha podido buscar. Inténtalo de nuevo."
        : results.length === 0
          ? "No hay ningún paciente con esos datos."
          : "";
  return (
    <div className="space-y-3">
      <label htmlFor={id} className="block text-base font-semibold">
        Buscar paciente
      </label>
      <div>
        <div className="relative">
          <MagnifyingGlassIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            id={id}
            type="search"
            autoComplete="off"
            placeholder="Nombre, documento o teléfono"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-11 pl-10"
          />
        </div>
        <p
          role="status"
          className={status ? "mt-3 text-sm text-muted-foreground" : "sr-only"}
        >
          {status ||
            (text &&
              (results.length === 1
                ? "1 paciente encontrado"
                : `${results.length} pacientes encontrados`))}
        </p>
      </div>
      {text && results.length > 0 && (
        <ul aria-label="Pacientes encontrados" className="divide-y">
          {results.map((patient) => {
            const name = `${patient.firstName} ${patient.lastName}`;
            return (
              <li
                key={patient.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{name}</p>
                  <p className="text-detail text-muted-foreground">
                    {patientIdentityLine(patient)}
                  </p>
                  <PatientInsurance patient={patient} />
                  {next[patient.id] && (
                    <NextAppointmentLine
                      next={next[patient.id]}
                      patientName={name}
                      onChanged={() => setChanges((n) => n + 1)}
                    />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button asChild variant="outline">
                    <Link
                      href={`/patients/${patient.id}`}
                      aria-label={`Ver la ficha de ${name}`}
                    >
                      Ver ficha
                    </Link>
                  </Button>
                  {canBook && (
                    <NewAppointmentDialog
                      practitioners={practitioners}
                      patient={{ id: patient.id, name }}
                      triggerLabel="Dar cita"
                      triggerAriaLabel={`Dar cita a ${name}`}
                      onCreated={() => {
                        setQuery("");
                        inputRef.current?.focus();
                      }}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {text && !searching && !failed && (
        <CreatePatientDialog
          insuranceOptions={insuranceOptions}
          triggerLabel="Crear paciente nuevo"
          triggerVariant={results.length > 0 ? "outline" : "default"}
          prefill={newPatientFromQuery(query)}
        />
      )}
    </div>
  );
}

// En recepción es lo primero: quien llama o llega casi siempre ya es paciente.
export function PatientSearchCard(props: PatientSearchProps) {
  return (
    <Card>
      <CardContent>
        <PatientSearch {...props} />
      </CardContent>
    </Card>
  );
}

export function PatientSearchDialog(props: PatientSearchProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <MagnifyingGlassIcon data-icon="inline-start" />
          Buscar paciente
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="sr-only">Buscar paciente</DialogTitle>
        </DialogHeader>
        <PatientSearch {...props} />
      </DialogContent>
    </Dialog>
  );
}
