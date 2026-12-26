"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { PossibleDuplicateWarning } from "@/components/patients/possible-duplicate-warning";
import type { PatientFormState } from "@/lib/actions/patients";
import type { InsuranceOption } from "@/lib/insurance";
import { focusFirstFieldError } from "@/lib/form-errors";
import {
  PATIENT_GENDER_LABEL,
  type DrugAllergiesStatus,
  type Patient,
} from "@/lib/types";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import {
  confirmDiscardUnsavedChanges,
  useFormDirtyState,
  useUnsavedChangesWarning,
} from "@/lib/unsaved-changes";
import { toast } from "sonner";

interface PatientFormProps {
  action: (
    prevState: PatientFormState,
    formData: FormData,
  ) => Promise<PatientFormState>;
  initialValues?: Partial<Patient>;
  submitLabel: string;
  // Pre-rendered JSX, not a component reference — this form can be used
  // from a Server Component page (e.g. /appointments/new), and only plain
  // React elements survive that server-to-client props boundary, not
  // function/forwardRef values like a bare icon component.
  submitIcon?: React.ReactNode;
  // Called after a successful submit — used by the dialog wrappers to
  // close themselves, since these actions revalidate instead of redirecting.
  onSuccess?: () => void;
  // Renders a secondary "Cancelar" button next to the submit button when
  // given — used by inline (non-modal) editing, where there's no dialog
  // chrome of its own to back out of. Omitted (as in every Dialog-based
  // use of this form) means no cancel button at all.
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  insuranceOptions?: InsuranceOption[];
  // Solo «Completar primera ficha»: la casilla «Sin alergias conocidas»
  // bajo las alergias (desactivada si hay texto), lo que va justo antes del
  // resumen clínico (los antecedentes) y el aviso al guardar.
  allergyStatus?: DrugAllergiesStatus;
  beforeNotes?: React.ReactNode;
  successMessage?: string;
}

const initialState: PatientFormState = {};

// Datos del paciente stays open and visible — it's the identity of the
// record, and what someone creating a patient fills in first. Datos de
// contacto lives inside a <details> (open by default: Teléfono is
// required, and hiding a required field behind a closed disclosure on the
// creation form would be a trap) so it reads as a secondary, collapsible
// block instead of doubling the form's visible height. Resumen clínico stays
// outside both, full width, since a multi-thousand-character legacy note
// doesn't belong sharing a row.
export function PatientForm({
  action,
  initialValues,
  submitLabel,
  submitIcon,
  onSuccess,
  onCancel,
  onDirtyChange,
  insuranceOptions,
  allergyStatus,
  beforeNotes,
  successMessage,
}: PatientFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [allergyText, setAllergyText] = useState(
    initialValues?.drugAllergies ?? "",
  );
  const [notes, setNotes] = useState(initialValues?.notes ?? "");
  const [identity, setIdentity] = useState({
    firstName: initialValues?.firstName ?? "",
    lastName: initialValues?.lastName ?? "",
    dateOfBirth: initialValues?.dateOfBirth?.slice(0, 10) ?? "",
    documentId: initialValues?.documentId ?? "",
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
  useUnsavedChangesWarning(isDirty);

  useEffect(() => {
    if (state.success) {
      captureBaseline();
      toast.success(
        successMessage ??
          (initialValues ? "Paciente actualizado." : "Paciente creado."),
      );
      onSuccessRef.current?.();
    }
  }, [state, initialValues, successMessage, captureBaseline]);

  useEffect(() => {
    focusFirstFieldError(formRef.current, state.fieldErrors);
  }, [state, formRef]);

  function cancelForm() {
    if (!confirmDiscardUnsavedChanges(dirtyRef.current)) return;
    captureBaseline();
    onCancel?.();
  }

  return (
    <form
      ref={formRef}
      onSubmit={keepValuesOnSubmit(formAction)}
      onInputCapture={onInputCapture}
      onChangeCapture={onChangeCapture}
      onClickCapture={onClickCapture}
      className="space-y-4"
    >
      <div className="space-y-4">
        <h3 className="text-sm font-medium">Datos del paciente</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="firstName">Nombre</Label>
            <Input
              id="firstName"
              name="firstName"
              defaultValue={initialValues?.firstName}
              onChange={(event) =>
                setIdentity((current) => ({
                  ...current,
                  firstName: event.target.value,
                }))
              }
              required
              disabled={pending}
              aria-invalid={!!state.fieldErrors?.firstName}
              aria-describedby={
                state.fieldErrors?.firstName ? "firstName-error" : undefined
              }
            />
            {state.fieldErrors?.firstName && (
              <p id="firstName-error" className="text-xs text-destructive">
                {state.fieldErrors.firstName}
              </p>
            )}
          </div>
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="lastName">Apellidos</Label>
            <Input
              id="lastName"
              name="lastName"
              defaultValue={initialValues?.lastName}
              onChange={(event) =>
                setIdentity((current) => ({
                  ...current,
                  lastName: event.target.value,
                }))
              }
              required
              disabled={pending}
              aria-invalid={!!state.fieldErrors?.lastName}
              aria-describedby={
                state.fieldErrors?.lastName ? "lastName-error" : undefined
              }
            />
            {state.fieldErrors?.lastName && (
              <p id="lastName-error" className="text-xs text-destructive">
                {state.fieldErrors.lastName}
              </p>
            )}
          </div>
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="documentId">Documento (DNI/NIE/pasaporte)</Label>
            <Input
              id="documentId"
              name="documentId"
              defaultValue={initialValues?.documentId ?? ""}
              onChange={(event) =>
                setIdentity((current) => ({
                  ...current,
                  documentId: event.target.value,
                }))
              }
              maxLength={20}
              disabled={pending}
              aria-invalid={!!state.fieldErrors?.documentId}
              aria-describedby={
                state.fieldErrors?.documentId ? "documentId-error" : undefined
              }
            />
            {state.fieldErrors?.documentId && (
              <p id="documentId-error" className="text-xs text-destructive">
                {state.fieldErrors.documentId}
              </p>
            )}
          </div>
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="dateOfBirth">Fecha de nacimiento</Label>
            <Input
              id="dateOfBirth"
              name="dateOfBirth"
              type="date"
              defaultValue={initialValues?.dateOfBirth?.slice(0, 10)}
              onChange={(event) =>
                setIdentity((current) => ({
                  ...current,
                  dateOfBirth: event.target.value,
                }))
              }
              // Alta: obligatoria. Edición: solo si el paciente ya la tiene,
              // para poder editar uno importado sin fecha sin inventarla.
              required={!initialValues || !!initialValues.dateOfBirth}
              disabled={pending}
              aria-invalid={!!state.fieldErrors?.dateOfBirth}
              aria-describedby={
                state.fieldErrors?.dateOfBirth ? "dateOfBirth-error" : undefined
              }
            />
            {state.fieldErrors?.dateOfBirth && (
              <p id="dateOfBirth-error" className="text-xs text-destructive">
                {state.fieldErrors.dateOfBirth}
              </p>
            )}
          </div>
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="gender">Género</Label>
            <select
              id="gender"
              name="gender"
              defaultValue={initialValues?.gender ?? ""}
              disabled={pending}
              className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
            >
              <option value="">Sin indicar</option>
              <option value="hombre">{PATIENT_GENDER_LABEL.hombre}</option>
              <option value="mujer">{PATIENT_GENDER_LABEL.mujer}</option>
            </select>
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
            <Label htmlFor="drugAllergies">Alergias medicamentosas</Label>
            <Input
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
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="currentMedications">Medicación actual</Label>
            <Input
              id="currentMedications"
              name="currentMedications"
              defaultValue={initialValues?.currentMedications ?? ""}
              disabled={pending}
            />
          </div>
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="insuranceEntityId">Aseguradora</Label>
            <select
              id="insuranceEntityId"
              name="insuranceEntityId"
              defaultValue={initialValues?.insuranceEntityId ?? ""}
              disabled={pending}
              className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
            >
              <option value="">Sin especificar</option>
              {insuranceOptions?.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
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
        {!initialValues && <PossibleDuplicateWarning values={identity} />}
      </div>

      <details open className="group rounded-lg border p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">
          Datos de contacto
          <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              defaultValue={initialValues?.email ?? ""}
              disabled={pending}
              aria-invalid={!!state.fieldErrors?.email}
              aria-describedby={
                state.fieldErrors?.email ? "email-error" : undefined
              }
            />
            {state.fieldErrors?.email && (
              <p id="email-error" className="text-xs text-destructive">
                {state.fieldErrors.email}
              </p>
            )}
          </div>
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="phone">Teléfono</Label>
            <Input
              id="phone"
              name="phone"
              defaultValue={initialValues?.phone ?? ""}
              required={!initialValues || !!initialValues.phone}
              disabled={pending}
              aria-invalid={!!state.fieldErrors?.phone}
              aria-describedby={
                state.fieldErrors?.phone ? "phone-error" : undefined
              }
            />
            {state.fieldErrors?.phone && (
              <p id="phone-error" className="text-xs text-destructive">
                {state.fieldErrors.phone}
              </p>
            )}
          </div>
          <div className="min-w-0 space-y-2 sm:col-span-6 md:col-span-4">
            <Label htmlFor="phone2">Teléfono 2</Label>
            <Input
              id="phone2"
              name="phone2"
              defaultValue={initialValues?.phone2 ?? ""}
              disabled={pending}
            />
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
      </details>

      {beforeNotes}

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
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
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
    </form>
  );
}
