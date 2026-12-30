"use client";

import { useEffect, useState } from "react";
import { ChevronLeftIcon, PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { listInsuranceOptionsAction } from "@/lib/actions/patients";
import {
  choosableInsuranceOptions,
  type InsuranceOption,
} from "@/lib/insurance-options";
import { PatientInsurance } from "@/components/patients/patient-insurance";
import { PossibleDuplicateWarning } from "@/components/patients/possible-duplicate-warning";
import { usePatientFields } from "@/components/appointments/appointment-form";
import { usePatientSearch } from "@/components/patients/use-patient-search";
import {
  firstMissingField,
  newPatientFromQuery,
  patientIdentityLine,
} from "@/lib/patient-identity";
import { cn } from "@/lib/utils";
import type { CreatedPatient } from "@/lib/actions/appointments";
import { latestBirthDate } from "@/lib/birth-date";

type Mode = "existing" | "new";

// Con resultados a la vista, lo que falta es pinchar uno.
const PICK_FROM_LIST =
  "Pulsa sobre el nombre del paciente en la lista para elegirlo.";

const NEW_PATIENT_FIELD = {
  firstName: "patientFirstName",
  lastName: "patientLastName",
  phone: "patientPhone",
} as const;

// Embedded inside the "Nueva cita" form: always starts by searching, so an
// existing patient isn't registered twice; when the person isn't there (a
// first call), "Crear paciente nuevo" opens the new-patient fields inline,
// with whatever was typed in the search already filled in. Field
// names for the "new" branch are prefixed with "patient" so they don't
// collide with the appointment's own date/time/notes fields in the same
// <form>; the parent server action reads them by name.
export function PatientPicker() {
  const { fieldErrors, createdPatient, submitCount = 0 } = usePatientFields();
  // «Elige un paciente…» (patientSearch) se quita al elegir uno y no vuelve
  // hasta otro intento de guardar, aunque luego se pulse «Cambiar».
  const [errorDismissedAt, setErrorDismissedAt] = useState<number | null>(null);
  // Adónde llevar el foco tras cambiar de vista (elegido, ficha nueva o
  // buscador): sin esto se quedaba en el cuerpo de la página.
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("existing");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CreatedPatient | null>(null);
  const {
    results,
    searching,
    failed: searchFailed,
  } = usePatientSearch(selected ? "" : query);
  const [newIdentity, setNewIdentity] = useState({
    firstName: "",
    lastName: "",
    dateOfBirth: "",
    documentId: "",
    phone: "",
  });
  const [insuranceEntityId, setInsuranceEntityId] = useState("");
  // null: aún sin pedir. Se piden la primera vez que se abre el alta.
  const [insuranceOptions, setInsuranceOptions] = useState<
    InsuranceOption[] | null
  >(null);
  const patientDisplayName =
    mode === "existing"
      ? selected
        ? `${selected.firstName} ${selected.lastName}`
        : ""
      : `${newIdentity.firstName} ${newIdentity.lastName}`.trim();

  // El paciente ya se ha dado de alta, pero la cita no (la hora se acaba de
  // ocupar, por ejemplo): queda elegido para no crearlo otra vez al reintentar.
  useEffect(() => {
    if (!createdPatient) return;
    setSelected(createdPatient);
    setMode("existing");
  }, [createdPatient]);

  useEffect(() => {
    if (!focusTarget) return;
    document.getElementById(focusTarget)?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  useEffect(() => {
    if (mode !== "new" || insuranceOptions !== null) return;
    let cancelled = false;
    listInsuranceOptionsAction()
      .then((options) => {
        if (!cancelled) setInsuranceOptions(options);
      })
      // Sin la lista el selector se queda solo con «Sin especificar»: la
      // cita se puede dar igual y la aseguradora se pone luego en la ficha.
      .catch(() => {
        if (!cancelled) setInsuranceOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, insuranceOptions]);

  const searchError =
    fieldErrors.patientSearch && errorDismissedAt !== submitCount
      ? results.length > 0
        ? PICK_FROM_LIST
        : fieldErrors.patientSearch
      : null;

  return (
    <div className="space-y-4">
      <input type="hidden" name="mode" value={mode} />
      <input
        type="hidden"
        name="patientDisplayName"
        value={patientDisplayName}
      />
      {mode === "existing" ? (
        <div className="space-y-2">
          <input type="hidden" name="patientId" value={selected?.id ?? ""} />
          {selected ? (
            <div
              id="patientSelected"
              tabIndex={-1}
              className="flex items-center justify-between rounded-md border p-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>
                <span className="sr-only">Paciente elegido: </span>
                <span className="font-medium">
                  {selected.firstName} {selected.lastName}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {patientIdentityLine(selected)}
                </span>
                <PatientInsurance patient={selected} />
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelected(null);
                  setQuery("");
                  setFocusTarget("patientSearch");
                }}
              >
                Cambiar
              </Button>
            </div>
          ) : (
            <>
              <Label htmlFor="patientSearch">
                Buscar paciente (nombre, documento o teléfono)
              </Label>
              <Input
                id="patientSearch"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                placeholder="Empieza a escribir..."
                aria-invalid={!!searchError}
                aria-describedby={
                  searchError ? "patientSearch-error" : undefined
                }
              />
              {searchError && (
                <p
                  id="patientSearch-error"
                  className="text-sm text-destructive"
                >
                  {searchError}
                </p>
              )}
              {searching && (
                <p className="text-xs text-muted-foreground">Buscando...</p>
              )}
              {results.length > 0 && (
                <ul className="divide-y rounded-md border">
                  {results.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                        onClick={() => {
                          setSelected(p);
                          setErrorDismissedAt(submitCount);
                          setFocusTarget("patientSelected");
                        }}
                      >
                        <span className="block font-medium">
                          {p.firstName} {p.lastName}
                        </span>
                        <span className="block text-detail text-muted-foreground">
                          {patientIdentityLine(p)}
                        </span>
                        <PatientInsurance patient={p} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!searching && query.trim() && results.length === 0 && (
                <p
                  role="status"
                  className={cn(
                    "text-sm",
                    searchFailed ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {searchFailed
                    ? "No se ha podido buscar. Inténtalo de nuevo."
                    : "No hay ningún paciente con esos datos."}
                </p>
              )}
              {query.trim() && (
                <Button
                  type="button"
                  variant={
                    !searching && !searchFailed && results.length === 0
                      ? "default"
                      : "outline"
                  }
                  className="w-full"
                  onClick={() => {
                    const identity = {
                      ...newIdentity,
                      ...newPatientFromQuery(query),
                    };
                    setNewIdentity(identity);
                    setMode("new");
                    setFocusTarget(
                      NEW_PATIENT_FIELD[firstMissingField(identity)],
                    );
                  }}
                >
                  <PlusIcon data-icon="inline-start" />
                  Crear paciente nuevo
                </Button>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="grid gap-4 rounded-md border p-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-fit"
            onClick={() => {
              setMode("existing");
              setFocusTarget("patientSearch");
            }}
          >
            <ChevronLeftIcon data-icon="inline-start" />
            Volver a buscar
          </Button>
          <p className="text-xs text-muted-foreground">
            Los campos con * son obligatorios.
          </p>
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-6 min-w-0 space-y-2">
              <Label htmlFor="patientFirstName" required>
                Nombre
              </Label>
              <Input
                id="patientFirstName"
                name="patientFirstName"
                required
                value={newIdentity.firstName}
                onChange={(event) =>
                  setNewIdentity((current) => ({
                    ...current,
                    firstName: event.target.value,
                  }))
                }
                aria-invalid={!!fieldErrors.patientFirstName}
                aria-describedby={
                  fieldErrors.patientFirstName
                    ? "patientFirstName-error"
                    : undefined
                }
              />
              {fieldErrors.patientFirstName && (
                <p
                  id="patientFirstName-error"
                  className="text-xs text-destructive"
                >
                  {fieldErrors.patientFirstName}
                </p>
              )}
            </div>
            <div className="col-span-6 min-w-0 space-y-2">
              <Label htmlFor="patientLastName" required>
                Apellidos
              </Label>
              <Input
                id="patientLastName"
                name="patientLastName"
                required
                value={newIdentity.lastName}
                onChange={(event) =>
                  setNewIdentity((current) => ({
                    ...current,
                    lastName: event.target.value,
                  }))
                }
                aria-invalid={!!fieldErrors.patientLastName}
                aria-describedby={
                  fieldErrors.patientLastName
                    ? "patientLastName-error"
                    : undefined
                }
              />
              {fieldErrors.patientLastName && (
                <p
                  id="patientLastName-error"
                  className="text-xs text-destructive"
                >
                  {fieldErrors.patientLastName}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-6 min-w-0 space-y-2">
              <Label htmlFor="patientDocumentId">
                Documento (DNI/NIE/pasaporte)
              </Label>
              <Input
                id="patientDocumentId"
                name="patientDocumentId"
                maxLength={20}
                value={newIdentity.documentId}
                onChange={(event) =>
                  setNewIdentity((current) => ({
                    ...current,
                    documentId: event.target.value,
                  }))
                }
                aria-invalid={!!fieldErrors.patientDocumentId}
                aria-describedby={
                  fieldErrors.patientDocumentId
                    ? "patientDocumentId-error"
                    : undefined
                }
              />
              {fieldErrors.patientDocumentId && (
                <p
                  id="patientDocumentId-error"
                  className="text-xs text-destructive"
                >
                  {fieldErrors.patientDocumentId}
                </p>
              )}
            </div>
            <div className="col-span-6 min-w-0 space-y-2">
              <Label htmlFor="patientDateOfBirth">Fecha de nacimiento</Label>
              <Input
                id="patientDateOfBirth"
                name="patientDateOfBirth"
                type="date"
                max={latestBirthDate()}
                value={newIdentity.dateOfBirth}
                onChange={(event) =>
                  setNewIdentity((current) => ({
                    ...current,
                    dateOfBirth: event.target.value,
                  }))
                }
                aria-invalid={!!fieldErrors.patientDateOfBirth}
                aria-describedby={
                  fieldErrors.patientDateOfBirth
                    ? "patientDateOfBirth-error"
                    : undefined
                }
              />
              {fieldErrors.patientDateOfBirth && (
                <p
                  id="patientDateOfBirth-error"
                  className="text-xs text-destructive"
                >
                  {fieldErrors.patientDateOfBirth}
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-12 gap-4">
            <div className="col-span-6 min-w-0 space-y-2">
              <Label htmlFor="patientPhone" required>
                Teléfono
              </Label>
              <Input
                id="patientPhone"
                name="patientPhone"
                required
                value={newIdentity.phone}
                onChange={(event) =>
                  setNewIdentity((current) => ({
                    ...current,
                    phone: event.target.value,
                  }))
                }
                aria-invalid={!!fieldErrors.patientPhone}
                aria-describedby={
                  fieldErrors.patientPhone ? "patientPhone-error" : undefined
                }
              />
              {fieldErrors.patientPhone && (
                <p id="patientPhone-error" className="text-xs text-destructive">
                  {fieldErrors.patientPhone}
                </p>
              )}
            </div>
            <div className="col-span-6 min-w-0 space-y-2">
              <Label htmlFor="patientInsuranceEntityId">Aseguradora</Label>
              <NativeSelect
                id="patientInsuranceEntityId"
                name="patientInsuranceEntityId"
                value={insuranceEntityId}
                onChange={(event) => setInsuranceEntityId(event.target.value)}
                aria-busy={insuranceOptions === null}
                aria-invalid={!!fieldErrors.patientInsuranceEntityId}
                aria-describedby={
                  fieldErrors.patientInsuranceEntityId
                    ? "patientInsuranceEntityId-error"
                    : undefined
                }
              >
                <option value="">Sin especificar</option>
                {choosableInsuranceOptions(insuranceOptions).map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
              {fieldErrors.patientInsuranceEntityId && (
                <p
                  id="patientInsuranceEntityId-error"
                  className="text-xs text-destructive"
                >
                  {fieldErrors.patientInsuranceEntityId}
                </p>
              )}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="patientEmail">Email</Label>
            <Input
              id="patientEmail"
              name="patientEmail"
              type="email"
              aria-invalid={!!fieldErrors.patientEmail}
              aria-describedby={
                fieldErrors.patientEmail ? "patientEmail-error" : undefined
              }
            />
            {fieldErrors.patientEmail && (
              <p id="patientEmail-error" className="text-xs text-destructive">
                {fieldErrors.patientEmail}
              </p>
            )}
          </div>
          <PossibleDuplicateWarning values={newIdentity} />
        </div>
      )}
    </div>
  );
}
