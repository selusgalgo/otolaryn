"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { PencilIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  updatePatientAction,
  type PatientFormState,
} from "@/lib/actions/patients";
import {
  choosableInsuranceOptions,
  type InsuranceOption,
} from "@/lib/insurance-options";
import { HolderPicker } from "@/components/patients/holder-picker";
import {
  HOLDER_RELATIONSHIP_LABEL,
  PATIENT_GENDER_LABEL,
  type Patient,
} from "@/lib/types";
import { cn, formatDateOnly, formatDocumentId } from "@/lib/utils";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { focusFirstFieldError } from "@/lib/form-errors";
import { useFieldErrors } from "@/lib/use-field-errors";
import { latestBirthDate } from "@/lib/birth-date";
import { formatPhone } from "@/lib/phone";
import {
  whenDiscardConfirmed,
  useFormDirtyState,
  useUnsavedChangesWarning,
} from "@/lib/unsaved-changes";
import { toast } from "sonner";

interface PatientDataCardProps {
  patient: Patient;
  insuranceOptions?: InsuranceOption[];
  insuranceName?: string;
  whatsappEnabled?: boolean;
}

const initialState: PatientFormState = {};

const CREATION_SOURCE_LABEL = {
  manual: "Manual",
  import: "Importación",
  whatsapp: "WhatsApp",
  unknown: "Desconocido",
} as const;

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50";

// Una fila "Etiqueta   valor" del bloque de datos: etiqueta en negrita a
// ancho fijo y valor en gris al lado, como una ficha en papel. El valor
// puede partir línea (direcciones, emails largos) sin empujar la etiqueta.
function InfoRow({ label, children }: { label: string; children?: ReactNode }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <div className="grid grid-cols-[7.25rem_minmax(0,1fr)] gap-x-3">
      <dt className="font-medium text-foreground">{label}</dt>
      <dd className="break-words text-muted-foreground">
        {empty ? "—" : children}
      </dd>
    </div>
  );
}

// Grupo de filas separado del anterior por una línea fina: datos
// personales / contacto / administrativos, para que la lista no sea un
// bloque continuo de quince filas iguales.
function InfoGroup({ children }: { children: ReactNode }) {
  return (
    <dl className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      {children}
    </dl>
  );
}

// El error de campo (si lo hay) se pinta debajo con id `profile-<id>-error`,
// el que referencian aria-describedby y focusFirstFieldError.
function EditField({
  id,
  label,
  required,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <Label
        htmlFor={id}
        required={required}
        className="text-xs text-muted-foreground"
      >
        {label}
      </Label>
      {children}
      {error && (
        <p id={`profile-${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

// Atributos de accesibilidad de un campo con posible error de servidor.
function errorProps(id: string, error?: string) {
  return {
    "aria-invalid": !!error,
    "aria-describedby": error ? `profile-${id}-error` : undefined,
  };
}

// «Datos del paciente»: lo administrativo, en la columna izquierda de la
// ficha bajo la identidad (al final, en móvil). «Editar»
// vive en la cabecera de la tarjeta, como en las demás de la ficha, y no
// abre un modal: cada valor pasa a ser su campo (también el nombre, que en
// la cabecera de la ficha solo se lee) con «Guardar cambios» y «Cancelar»
// debajo, nunca donde estaba «Editar».
export function PatientDataCard({
  patient,
  insuranceOptions,
  insuranceName,
  whatsappEnabled = false,
}: PatientDataCardProps) {
  const [editing, setEditing] = useState(false);
  // formatDocumentId returns "-" for a missing/placeholder document — blank
  // reads better than a lone dash for an empty field in this ficha.
  const documentDisplay = formatDocumentId(patient.documentId);
  const boundUpdate = updatePatientAction.bind(null, patient.id);
  const [state, formAction, pending] = useActionState(
    boundUpdate,
    initialState,
  );
  const {
    formRef,
    isDirty,
    dirtyRef,
    captureBaseline,
    onInputCapture,
    onChangeCapture,
    onClickCapture,
  } = useFormDirtyState();
  const fieldErrors = useFieldErrors(formRef, state.fieldErrors);
  useUnsavedChangesWarning(editing && isDirty);

  useEffect(() => {
    if (editing) captureBaseline();
  }, [editing, captureBaseline]);

  useEffect(() => {
    if (state.success) {
      captureBaseline();
      toast.success("Datos del paciente guardados.");
      setEditing(false);
    }
  }, [state, captureBaseline]);

  useEffect(() => {
    focusFirstFieldError(formRef.current, state.fieldErrors);
  }, [state, formRef]);

  function cancelEditing() {
    whenDiscardConfirmed(dirtyRef.current, () => {
      captureBaseline();
      setEditing(false);
    });
  }

  return (
    <Card id="datos">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Datos del paciente</CardTitle>
        {!editing && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            <PencilIcon data-icon="inline-start" />
            Editar
          </Button>
        )}
      </CardHeader>
      {editing ? (
        <form
          ref={formRef}
          onSubmit={keepValuesOnSubmit(formAction)}
          onInputCapture={onInputCapture}
          onChangeCapture={onChangeCapture}
          onClickCapture={onClickCapture}
        >
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="firstName"
              required
              error={fieldErrors.firstName}
              label="Nombre"
            >
              <Input
                id="firstName"
                name="firstName"
                defaultValue={patient.firstName}
                required
                disabled={pending}
                {...errorProps("firstName", fieldErrors.firstName)}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="lastName"
              required
              error={fieldErrors.lastName}
              label="Apellidos"
            >
              <Input
                id="lastName"
                name="lastName"
                defaultValue={patient.lastName}
                required
                disabled={pending}
                {...errorProps("lastName", fieldErrors.lastName)}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="documentId"
              error={fieldErrors.documentId}
              label="Documento (DNI/NIE)"
            >
              <Input
                id="documentId"
                name="documentId"
                defaultValue={patient.documentId ?? ""}
                maxLength={20}
                disabled={pending}
                {...errorProps("documentId", fieldErrors.documentId)}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="dateOfBirth"
              required={!!patient.dateOfBirth}
              error={fieldErrors.dateOfBirth}
              label="Fecha de nacimiento"
            >
              <Input
                id="dateOfBirth"
                name="dateOfBirth"
                type="date"
                max={latestBirthDate(patient.dateOfBirth)}
                defaultValue={patient.dateOfBirth?.slice(0, 10)}
                // Obligatorio solo si el paciente ya la tiene: así no se
                // puede borrar, pero un paciente importado sin fecha se
                // puede editar sin tener que inventarla.
                required={!!patient.dateOfBirth}
                disabled={pending}
                {...errorProps("dateOfBirth", fieldErrors.dateOfBirth)}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="gender"
              label="Género"
            >
              <select
                id="gender"
                name="gender"
                defaultValue={patient.gender ?? ""}
                disabled={pending}
                className={SELECT_CLASS}
              >
                <option value="">Sin indicar</option>
                <option value="hombre">{PATIENT_GENDER_LABEL.hombre}</option>
                <option value="mujer">{PATIENT_GENDER_LABEL.mujer}</option>
              </select>
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="profession"
              label="Profesión"
            >
              <Input
                id="profession"
                name="profession"
                defaultValue={patient.profession ?? ""}
                disabled={pending}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="phone"
              required={!!patient.phone}
              error={fieldErrors.phone}
              label="Teléfono"
            >
              <Input
                id="phone"
                name="phone"
                defaultValue={patient.phone ?? ""}
                required={!!patient.phone}
                disabled={pending}
                {...errorProps("phone", fieldErrors.phone)}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="phone2"
              error={fieldErrors.phone2}
              label="Teléfono 2"
            >
              <Input
                id="phone2"
                name="phone2"
                defaultValue={patient.phone2 ?? ""}
                disabled={pending}
                {...errorProps("phone2", fieldErrors.phone2)}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="email"
              error={fieldErrors.email}
              label="Email"
            >
              <Input
                id="email"
                name="email"
                type="email"
                defaultValue={patient.email ?? ""}
                disabled={pending}
                {...errorProps("email", fieldErrors.email)}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="address"
              label="Dirección"
            >
              <Input
                id="address"
                name="address"
                defaultValue={patient.address ?? ""}
                disabled={pending}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="postalCode"
              label="C.P."
            >
              <Input
                id="postalCode"
                name="postalCode"
                maxLength={10}
                defaultValue={patient.postalCode ?? ""}
                disabled={pending}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="city"
              label="Ciudad/Población"
            >
              <Input
                id="city"
                name="city"
                defaultValue={patient.city ?? ""}
                disabled={pending}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="province"
              label="Provincia"
            >
              <Input
                id="province"
                name="province"
                defaultValue={patient.province ?? ""}
                disabled={pending}
              />
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="insuranceEntityId"
              label="Aseguradora"
            >
              <select
                id="insuranceEntityId"
                name="insuranceEntityId"
                defaultValue={patient.insuranceEntityId ?? ""}
                disabled={pending}
                className={SELECT_CLASS}
              >
                <option value="">Sin especificar</option>
                {choosableInsuranceOptions(
                  insuranceOptions,
                  patient.insuranceEntityId,
                ).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </EditField>
            <EditField
              className="min-w-0 sm:col-span-6 lg:col-span-12"
              id="insuranceNumber"
              label="Nº de seguro privado"
            >
              <Input
                id="insuranceNumber"
                name="insuranceNumber"
                defaultValue={patient.insuranceNumber ?? ""}
                maxLength={50}
                disabled={pending}
              />
            </EditField>
            <div className="min-w-0 space-y-1 sm:col-span-6 lg:col-span-12">
              <Label
                htmlFor="firstConsultationOverride"
                className="text-xs text-muted-foreground"
              >
                Primera consulta
              </Label>
              {/* Sigue calculándose sola desde «Consultas» cuando
                  hay una consulta registrada — este campo es solo para
                  cubrir el caso contrario (una primera visita real que
                  nunca se registró como consulta). Vacío aquí no borra
                  una fecha calculada, solo dice "no hay nada que anular". */}
              <Input
                id="firstConsultationOverride"
                name="firstConsultationOverride"
                type="date"
                defaultValue={patient.firstConsultationOverride ?? ""}
                disabled={pending}
              />
              <p className="text-xs text-muted-foreground">
                Solo si la primera consulta no está registrada en «Consultas».
              </p>
            </div>
            <div className="min-w-0 sm:col-span-12">
              <HolderPicker
                patientId={patient.id}
                initialHolder={patient.holder ?? null}
                initialRelationship={patient.holderRelationship}
                hasDependents={(patient.dependents?.length ?? 0) > 0}
                disabled={pending}
              />
            </div>
            {state.error && (
              <p
                role="alert"
                className="text-sm text-destructive sm:col-span-12"
              >
                {state.error}
              </p>
            )}
            <div className="flex gap-2 sm:col-span-12">
              <Button type="submit" size="sm" disabled={pending}>
                {pending ? "Guardando..." : "Guardar cambios"}
              </Button>
              <Button
                type="button"
                size="sm"
                data-ignore-dirty="true"
                variant="outline"
                onClick={cancelEditing}
                disabled={pending}
              >
                Cancelar
              </Button>
            </div>
          </CardContent>
        </form>
      ) : (
        <CardContent className="space-y-4 text-sm">
          <InfoGroup>
            <InfoRow label="Documento">
              {documentDisplay !== "-"
                ? documentDisplay
                : patient.holder?.documentId
                  ? `${formatDocumentId(patient.holder.documentId)} (del titular)`
                  : null}
            </InfoRow>
            <InfoRow label="Nacimiento">
              {patient.dateOfBirth ? formatDateOnly(patient.dateOfBirth) : null}
            </InfoRow>
            <InfoRow label="Género">
              {patient.gender ? PATIENT_GENDER_LABEL[patient.gender] : null}
            </InfoRow>
            <InfoRow label="Profesión">{patient.profession}</InfoRow>
          </InfoGroup>

          <InfoGroup>
            <InfoRow label="Teléfono">
              {patient.phone && formatPhone(patient.phone)}
            </InfoRow>
            {patient.phone2 && (
              <InfoRow label="Teléfono 2">
                {formatPhone(patient.phone2)}
              </InfoRow>
            )}
            <InfoRow label="Email">
              {patient.email && (
                <span className="break-all">{patient.email}</span>
              )}
            </InfoRow>
            <InfoRow label="Dirección">{patient.address}</InfoRow>
            <InfoRow label="C.P.">{patient.postalCode}</InfoRow>
            <InfoRow label="Ciudad">{patient.city}</InfoRow>
            <InfoRow label="Provincia">{patient.province}</InfoRow>
          </InfoGroup>

          <InfoGroup>
            <InfoRow label="Aseguradora">{insuranceName}</InfoRow>
            <InfoRow label="Nº de seguro">{patient.insuranceNumber}</InfoRow>
            <InfoRow label="Primera consulta">
              {patient.firstConsultationDate
                ? formatDateOnly(patient.firstConsultationDate)
                : null}
            </InfoRow>
            {(whatsappEnabled || patient.creationSource !== "whatsapp") && (
              <InfoRow label="Origen del alta">
                {CREATION_SOURCE_LABEL[patient.creationSource ?? "unknown"]}
              </InfoRow>
            )}
            {patient.holder && (
              <InfoRow label="A cargo de">
                <Link
                  href={`/patients/${patient.holder.id}`}
                  className="text-foreground hover:underline"
                >
                  {patient.holder.firstName} {patient.holder.lastName}
                </Link>
                {patient.holderRelationship && (
                  <span className="block text-xs">
                    {HOLDER_RELATIONSHIP_LABEL[patient.holderRelationship]}
                  </span>
                )}
              </InfoRow>
            )}
            {patient.dependents && patient.dependents.length > 0 && (
              <InfoRow label="Familiares a cargo">
                <ul className="space-y-1">
                  {patient.dependents.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`/patients/${d.id}`}
                        className="text-foreground hover:underline"
                      >
                        {d.firstName} {d.lastName}
                      </Link>
                      {d.holderRelationship && (
                        <span className="block text-xs">
                          {HOLDER_RELATIONSHIP_LABEL[d.holderRelationship]}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </InfoRow>
            )}
          </InfoGroup>
        </CardContent>
      )}
    </Card>
  );
}
