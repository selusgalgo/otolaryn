"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { NewAppointmentDialog } from "@/components/appointments/new-appointment-dialog";
import { CreatePatientDialog } from "@/components/patients/create-patient-dialog";
import { PatientInsurance } from "@/components/patients/patient-insurance";
import { usePatientSearch } from "@/components/patients/use-patient-search";
import { Button } from "@/components/ui/button";
import { HomeCard } from "@/components/dashboard/home-card";
import { CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
                  <p className="text-xs text-muted-foreground">
                    {patientIdentityLine(patient)}
                  </p>
                  <PatientInsurance patient={patient} />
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
    <HomeCard>
      <CardContent>
        <PatientSearch {...props} />
      </CardContent>
    </HomeCard>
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
