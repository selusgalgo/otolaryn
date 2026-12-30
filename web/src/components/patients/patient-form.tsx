"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { PossibleDuplicateWarning } from "@/components/patients/possible-duplicate-warning";
import type { PatientFormState } from "@/lib/actions/patients";
import {
  choosableInsuranceOptions,
  type InsuranceOption,
} from "@/lib/insurance-options";
import { latestBirthDate } from "@/lib/birth-date";
import { focusFirstFieldError } from "@/lib/form-errors";
import { useFieldErrors } from "@/lib/use-field-errors";
import {
  PATIENT_GENDER_LABEL,
  type DrugAllergiesStatus,
  type Patient,
} from "@/lib/types";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import {
  whenDiscardConfirmed,
  useFormDirtyState,
  useUnsavedChangesWarning,
} from "@/lib/unsaved-changes";
import type { NewPatientPrefill } from "@/lib/patient-identity";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface PatientFormProps {
  action: (
    prevState: PatientFormState,
    formData: FormData,
  ) => Promise<PatientFormState>;
  initialValues?: Partial<Patient>;
  // En el alta, lo que ya se ha escrito en el buscador. No es initialValues:
  // con él, el formulario se comporta como el de un paciente que ya existe.
  prefill?: NewPatientPrefill;
  submitLabel: string;
  // Pre-rendered JSX, not a component reference — this form can be used
  // from a Server Component page (e.g. /appointments/new), and only plain
  // React elements survive that server-to-client props boundary, not
  // function/forwardRef values like a bare icon component.
  submitIcon?: React.ReactNode;
  // Called after a successful submit — used by the dialog wrappers to
  // close themselves, since these actions revalidate instead of redirecting.
  onSuccess?: (state: PatientFormState) => void;
  // Renders a secondary "Cancelar" button next to the submit button when
  // given — used by inline (non-modal) editing, where there's no dialog
  // chrome of its own to back out of. Omitted (as in every Dialog-based
  // use of this form) means no cancel button at all.
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  insuranceOptions?: InsuranceOption[];
  // Con él, la casilla «Sin alergias conocidas» bajo las alergias
  // (desactivada si hay texto): en el alta y en «Completar primera ficha».
  allergyStatus?: DrugAllergiesStatus;
  // Solo «Completar primera ficha»: lo clínico arriba y los datos
  // administrativos plegados debajo, lo que va justo antes del resumen
  // clínico (los antecedentes) y el aviso al guardar.
  clinicalFirst?: boolean;
  beforeNotes?: React.ReactNode;
  successMessage?: string;
  // El pie fijo con los botones, donde algo más tape el borde de abajo.
  footerClassName?: string;
}

const initialState: PatientFormState = {};

// Un campo obligatorio vacío o mal escrito no se vería plegado.
function openOnInvalid(event: React.SyntheticEvent<HTMLDetailsElement>) {
  event.currentTarget.open = true;
}

// En el alta, solo lo que hace falta para dar una cita (nombre, apellidos,
// teléfono y nacimiento); el resto, en «Añadir más datos». Al editar, todo a
// la vista: se viene a cambiar algo concreto.
export function PatientForm({
  action,
  initialValues,
  prefill,
  submitLabel,
  submitIcon,
  onSuccess,
  onCancel,
  onDirtyChange,
  insuranceOptions,
  allergyStatus,
  clinicalFirst = false,
  beforeNotes,
  successMessage,
  footerClassName,
}: PatientFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [allergyText, setAllergyText] = useState(
    initialValues?.drugAllergies ?? "",
  );
  const [notes, setNotes] = useState(initialValues?.notes ?? "");
  const [identity, setIdentity] = useState({
    firstName: initialValues?.firstName ?? prefill?.firstName ?? "",
    lastName: initialValues?.lastName ?? prefill?.lastName ?? "",
    dateOfBirth: initialValues?.dateOfBirth?.slice(0, 10) ?? "",
    documentId: initialValues?.documentId ?? prefill?.documentId ?? "",
    phone: initialValues?.phone ?? prefill?.phone ?? "",
  });
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);
  const {
    formRef,
    isDirty,
    dirtyRef,
    markDirty,
    scheduleRefresh,
    captureBaseline,
    onInputCapture,
    onChangeCapture,
    onClickCapture,
  } = useFormDirtyState(onDirtyChange);
  const fieldErrors = useFieldErrors(formRef, state.fieldErrors);
  useUnsavedChangesWarning(isDirty);

  useEffect(() => {
    if (state.success) {
      captureBaseline();
      toast.success(
        successMessage ??
          (initialValues ? "Paciente actualizado." : "Paciente creado."),
      );
      onSuccessRef.current?.(state);
    }
  }, [state, initialValues, successMessage, captureBaseline]);

  useEffect(() => {
    focusFirstFieldError(formRef.current, state.fieldErrors);
  }, [state, formRef]);

  function cancelForm() {
    whenDiscardConfirmed(dirtyRef.current, () => {
      captureBaseline();
      onCancel?.();
    });
  }

  // Lo que se pregunta siempre, al dar de alta y al editar: con esto ya se
  // puede dar una cita.
  const mainFields = (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
      <div className="min-w-0 space-y-2 sm:col-span-6">
        <Label htmlFor="firstName" required>
          Nombre
        </Label>
        <Input
          id="firstName"
          name="firstName"
          defaultValue={initialValues?.firstName ?? prefill?.firstName}
          onChange={(event) =>
            setIdentity((current) => ({
              ...current,
              firstName: event.target.value,
            }))
          }
          required
          disabled={pending}
          aria-invalid={!!fieldErrors.firstName}
          aria-describedby={
            fieldErrors.firstName ? "firstName-error" : undefined
          }
        />
        {fieldErrors.firstName && (
          <p id="firstName-error" className="text-xs text-destructive">
            {fieldErrors.firstName}
          </p>
        )}
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6">
        <Label htmlFor="lastName" required>
          Apellidos
        </Label>
        <Input
          id="lastName"
          name="lastName"
          defaultValue={initialValues?.lastName ?? prefill?.lastName}
          onChange={(event) =>
            setIdentity((current) => ({
              ...current,
              lastName: event.target.value,
            }))
          }
          required
          disabled={pending}
          aria-invalid={!!fieldErrors.lastName}
          aria-describedby={fieldErrors.lastName ? "lastName-error" : undefined}
        />
        {fieldErrors.lastName && (
          <p id="lastName-error" className="text-xs text-destructive">
            {fieldErrors.lastName}
          </p>
        )}
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6">
        <Label
          htmlFor="phone"
          required={!initialValues || !!initialValues.phone}
        >
          Teléfono
        </Label>
        <Input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          defaultValue={initialValues?.phone ?? prefill?.phone ?? ""}
          onChange={(event) =>
            setIdentity((current) => ({
              ...current,
              phone: event.target.value,
            }))
          }
          required={!initialValues || !!initialValues.phone}
          disabled={pending}
          aria-invalid={!!fieldErrors.phone}
          aria-describedby={fieldErrors.phone ? "phone-error" : undefined}
        />
        {fieldErrors.phone && (
          <p id="phone-error" className="text-xs text-destructive">
            {fieldErrors.phone}
          </p>
        )}
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6">
        <Label htmlFor="dateOfBirth" required={!!initialValues?.dateOfBirth}>
          Fecha de nacimiento
        </Label>
        <Input
          id="dateOfBirth"
          name="dateOfBirth"
          type="date"
          max={latestBirthDate(initialValues?.dateOfBirth)}
          defaultValue={initialValues?.dateOfBirth?.slice(0, 10)}
          onChange={(event) =>
            setIdentity((current) => ({
              ...current,
              dateOfBirth: event.target.value,
            }))
          }
          // Opcional, como en el alta desde la cita. Al editar no se puede
          // borrar la que ya tiene.
          required={!!initialValues?.dateOfBirth}
          disabled={pending}
          aria-invalid={!!fieldErrors.dateOfBirth}
          aria-describedby={
            fieldErrors.dateOfBirth ? "dateOfBirth-error" : undefined
          }
        />
        {fieldErrors.dateOfBirth && (
          <p id="dateOfBirth-error" className="text-xs text-destructive">
            {fieldErrors.dateOfBirth}
          </p>
        )}
      </div>
    </div>
  );
  const otherFields = (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="documentId">Documento (DNI/NIE/pasaporte)</Label>
        <Input
          id="documentId"
          name="documentId"
          defaultValue={initialValues?.documentId ?? prefill?.documentId ?? ""}
          onChange={(event) =>
            setIdentity((current) => ({
              ...current,
              documentId: event.target.value,
            }))
          }
          maxLength={20}
          disabled={pending}
          aria-invalid={!!fieldErrors.documentId}
          aria-describedby={
            fieldErrors.documentId ? "documentId-error" : undefined
          }
        />
        {fieldErrors.documentId && (
          <p id="documentId-error" className="text-xs text-destructive">
            {fieldErrors.documentId}
          </p>
        )}
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="gender">Género</Label>
        <NativeSelect
          id="gender"
          name="gender"
          defaultValue={initialValues?.gender ?? ""}
          disabled={pending}
        >
          <option value="">Sin indicar</option>
          <option value="hombre">{PATIENT_GENDER_LABEL.hombre}</option>
          <option value="mujer">{PATIENT_GENDER_LABEL.mujer}</option>
        </NativeSelect>
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="profession">Profesión</Label>
        <Input
          id="profession"
          name="profession"
          defaultValue={initialValues?.profession ?? ""}
          disabled={pending}
        />
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="insuranceEntityId">Aseguradora</Label>
        <NativeSelect
          id="insuranceEntityId"
          name="insuranceEntityId"
          defaultValue={initialValues?.insuranceEntityId ?? ""}
          disabled={pending}
        >
          <option value="">Sin especificar</option>
          {choosableInsuranceOptions(
            insuranceOptions,
            initialValues?.insuranceEntityId,
          ).map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="insuranceNumber">Nº de seguro privado</Label>
        <Input
          id="insuranceNumber"
          name="insuranceNumber"
          defaultValue={initialValues?.insuranceNumber ?? ""}
          maxLength={50}
          disabled={pending}
        />
      </div>
    </div>
  );
  // Varias líneas, como sus tarjetas de la ficha: en un campo de una línea se
  // perderían los saltos de un texto que ya los trae.
  const allergyAndMedicationFields = (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
      <div className="min-w-0 space-y-2 sm:col-span-6">
        <Label htmlFor="drugAllergies">Alergias medicamentosas</Label>
        <Textarea
          id="drugAllergies"
          name="drugAllergies"
          defaultValue={initialValues?.drugAllergies ?? ""}
          onChange={(event) => setAllergyText(event.target.value)}
          disabled={pending}
        />
        {allergyStatus && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="noKnownAllergies"
              name="noKnownAllergies"
              defaultChecked={allergyStatus === "sin_alergias"}
              disabled={pending || allergyText.trim() !== ""}
            />
            <Label htmlFor="noKnownAllergies" className="font-normal">
              Sin alergias conocidas
            </Label>
          </div>
        )}
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6">
        <Label htmlFor="currentMedications">Medicación actual</Label>
        <Textarea
          id="currentMedications"
          name="currentMedications"
          defaultValue={initialValues?.currentMedications ?? ""}
          disabled={pending}
        />
      </div>
    </div>
  );
  const contactFields = (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          defaultValue={initialValues?.email ?? ""}
          disabled={pending}
          aria-invalid={!!fieldErrors.email}
          aria-describedby={fieldErrors.email ? "email-error" : undefined}
        />
        {fieldErrors.email && (
          <p id="email-error" className="text-xs text-destructive">
            {fieldErrors.email}
          </p>
        )}
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="phone2">Teléfono 2</Label>
        <Input
          id="phone2"
          name="phone2"
          type="tel"
          inputMode="tel"
          defaultValue={initialValues?.phone2 ?? ""}
          disabled={pending}
          aria-invalid={!!fieldErrors.phone2}
          aria-describedby={fieldErrors.phone2 ? "phone2-error" : undefined}
        />
        {fieldErrors.phone2 && (
          <p id="phone2-error" className="text-xs text-destructive">
            {fieldErrors.phone2}
          </p>
        )}
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-12">
        <Label htmlFor="address">Dirección</Label>
        <Input
          id="address"
          name="address"
          defaultValue={initialValues?.address ?? ""}
          disabled={pending}
        />
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="city">Ciudad/Población</Label>
        <Input
          id="city"
          name="city"
          defaultValue={initialValues?.city ?? ""}
          disabled={pending}
        />
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="postalCode">C.P.</Label>
        <Input
          id="postalCode"
          name="postalCode"
          maxLength={10}
          defaultValue={initialValues?.postalCode ?? ""}
          disabled={pending}
        />
      </div>
      <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
        <Label htmlFor="province">Provincia</Label>
        <Input
          id="province"
          name="province"
          defaultValue={initialValues?.province ?? ""}
          disabled={pending}
        />
      </div>
    </div>
  );
  const clinicalSummary = (
    <div className="space-y-2">
      <Label>Resumen clínico</Label>
      <input type="hidden" name="notes" value={notes} />
      <RichTextEditor
        value={notes}
        onChange={(value) => {
          markDirty();
          setNotes(value);
          scheduleRefresh();
        }}
        disabled={pending}
      />
    </div>
  );
  const requiredHint = (
    <p className="text-xs text-muted-foreground">
      Los campos con * son obligatorios.
    </p>
  );

  return (
    <form
      ref={formRef}
      onSubmit={keepValuesOnSubmit(formAction)}
      onInputCapture={onInputCapture}
      onChangeCapture={onChangeCapture}
      onClickCapture={onClickCapture}
      className="space-y-4"
    >
      {clinicalFirst ? (
        <>
          {allergyAndMedicationFields}
          {beforeNotes}
          {clinicalSummary}
          <details
            className="group rounded-lg border p-4"
            onInvalidCapture={openOnInvalid}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
              <span>
                Datos personales y de contacto
                <span className="block text-xs font-normal text-muted-foreground">
                  Nombre, fecha de nacimiento, teléfono, dirección y aseguradora
                </span>
              </span>
              <ChevronDownIcon className="size-4 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-4 space-y-4">
              {requiredHint}
              {mainFields}
              {otherFields}
              {contactFields}
            </div>
          </details>
        </>
      ) : initialValues ? (
        <>
          <div className="space-y-4">
            <h3 className="text-sm font-medium">Datos del paciente</h3>
            {requiredHint}
            {mainFields}
            {otherFields}
            {allergyAndMedicationFields}
          </div>
          <details
            open
            className="group rounded-lg border p-4"
            onInvalidCapture={openOnInvalid}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">
              Datos de contacto
              <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-4">{contactFields}</div>
          </details>
          {beforeNotes}
          {clinicalSummary}
        </>
      ) : (
        <>
          {requiredHint}
          {mainFields}
          <PossibleDuplicateWarning values={identity} />
          <details
            className="group rounded-lg border p-4"
            // Con el documento ya escrito en el buscador, que se vea.
            open={!!prefill?.documentId}
            onInvalidCapture={openOnInvalid}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
              <span>
                Añadir más datos
                <span className="block text-xs font-normal text-muted-foreground">
                  Documento, aseguradora, alergias, medicación, dirección y
                  resumen clínico
                </span>
              </span>
              <ChevronDownIcon className="size-4 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-4 space-y-4">
              {otherFields}
              {allergyAndMedicationFields}
              {contactFields}
              {beforeNotes}
              {clinicalSummary}
            </div>
          </details>
        </>
      )}

      {/* Siempre a la vista: el formulario no cabe entero en la pantalla. */}
      <div
        className={cn(
          "sticky bottom-0 z-10 space-y-2 border-t bg-popover py-3",
          footerClassName,
        )}
      >
        {state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? (
              "Guardando..."
            ) : (
              <>
                {submitIcon}
                {submitLabel}
              </>
            )}
          </Button>
          {onCancel && (
            <Button
              type="button"
              data-ignore-dirty="true"
              variant="outline"
              onClick={cancelForm}
              disabled={pending}
            >
              Cancelar
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
