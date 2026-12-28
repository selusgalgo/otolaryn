"use client";

import {
  createContext,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { ChooseSlotDialog } from "@/components/appointments/choose-slot-dialog";
import { DurationPicker } from "@/components/appointments/duration-picker";
import { TypeDuration } from "@/components/appointments/type-duration";
import { CalendarDaysIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
} from "@/lib/appointment-status";
import type {
  AppointmentFormState,
  CreatedPatient,
} from "@/lib/actions/appointments";
import type { Booking } from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import {
  clinicDateInputValue,
  clinicLocalToUtcIso,
  clinicTimeInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AgendaAppointment, AppointmentType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import {
  useFormDirtyState,
  useUnsavedChangesWarning,
} from "@/lib/unsaved-changes";
import { focusFirstFieldError } from "@/lib/form-errors";
import { useFieldErrors } from "@/lib/use-field-errors";
import { toast } from "sonner";

interface AppointmentFormProps {
  action: (
    prevState: AppointmentFormState,
    formData: FormData,
  ) => Promise<AppointmentFormState>;
  initialValues?: AgendaAppointment;
  submitLabel: string;
  submitIcon?: React.ReactNode;
  // Status is only editable once an appointment exists — a new one always
  // starts as "scheduled" (the backend doesn't even accept status on create).
  showStatus?: boolean;
  // null (or omitted): profesional role — the backend auto-assigns the
  // appointment to the caller, so there's nothing to pick and the field is
  // hidden. A non-null array (possibly empty): admin/recepcion, who must
  // pick a profesional explicitly — see getPractitionerOptions(). Only when
  // editing: a booking brings its own.
  practitioners?: PractitionerOption[] | null;
  // Las duraciones de Configuración → Citas. Solo al editar, como el anterior.
  durationOptions?: number[];
  // Al editar para cambiarla de hora: abre directamente los huecos libres.
  startWithSlots?: boolean;
  // El catálogo de tipos de cita. Solo al editar: una cita nueva lo trae en
  // booking.
  appointmentTypes?: AppointmentType[];
  // Una cita nueva: el día, la hora y la duración ya están elegidos en
  // SlotPicker, así que se enseñan como resumen (y viajan en campos ocultos)
  // junto a los datos del paciente. Solo puede faltar el profesional, cuando
  // hay varios libres. Puede cambiar con el formulario abierto, sin perder lo
  // escrito. Sin booking, el formulario edita initialValues.
  booking?: Booking;
  // <PatientPicker />, dentro del mismo <form> para que el paciente y la cita
  // se envíen juntos.
  children?: React.ReactNode;
  // Called after a successful submit — used by the dialog wrappers to
  // close themselves, since those actions revalidate instead of redirecting.
  onSuccess?: () => void;
  confirmationPatientName?: string;
  // Lets a dialog ask before closing after the person has changed a field.
  onDirtyChange?: (dirty: boolean) => void;
  // Un segundo botón junto al de guardar.
  onCancel?: () => void;
  cancelLabel?: string;
}

const initialState: AppointmentFormState = {};

const PatientFieldsContext = createContext<{
  fieldErrors: Record<string, string>;
  createdPatient?: CreatedPatient;
  // Cuántas veces se ha intentado guardar: el buscador vuelve a enseñar su
  // error en cada intento aunque antes lo hubiera quitado al elegir paciente.
  submitCount?: number;
}>({ fieldErrors: {} });

// Al pedir la cita sin haber pinchado ningún paciente (el mismo texto que
// devuelve la acción del servidor).
const CHOOSE_PATIENT = "Elige un paciente de la lista o crea uno nuevo.";

export function usePatientFields() {
  return useContext(PatientFieldsContext);
}

// Los errores que dependen de la hora elegida: al elegir otra ya no valen.
const SLOT_FIELDS = [
  "date",
  "time",
  "durationMinutes",
  "practitionerId",
  "appointmentTypeId",
];

// Clinic-timezone getters, not the viewer's/process's own — the create/
// update actions parse "<date>T<time>" as clinic-local (Europe/Madrid)
// wall-clock time (see clinicLocalToUtcIso), so pre-filling from anything
// else would show a shifted time for anyone (or any server) outside that
// zone.
const toDateInputValue = clinicDateInputValue;
const toTimeInputValue = clinicTimeInputValue;

export function AppointmentForm({
  action,
  initialValues,
  submitLabel,
  submitIcon,
  showStatus,
  practitioners: editPractitioners,
  durationOptions = [],
  appointmentTypes = [],
  startWithSlots = false,
  booking,
  children,
  onSuccess,
  confirmationPatientName,
  onDirtyChange,
  onCancel,
  cancelLabel = "Cancelar",
}: AppointmentFormProps) {
  const [state, formAction, pending] = useActionState(
    async (prev: AppointmentFormState, formData: FormData) => {
      const result = await action(prev, formData);
      // Aquí y no al pintar el resultado: al cambiarla de día, la cita (y con
      // ella este formulario) puede dejar de estar en pantalla.
      if (result?.success) confirmSaved(formData);
      return result;
    },
    initialState,
  );
  const {
    formRef,
    isDirty,
    scheduleRefresh,
    captureBaseline,
    onInputCapture,
    onChangeCapture,
    onClickCapture,
  } = useFormDirtyState(onDirtyChange);
  useUnsavedChangesWarning(isDirty);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const timeInputRef = useRef<HTMLInputElement>(null);
  const slotButtonRef = useRef<HTMLButtonElement>(null);
  const typeSelectRef = useRef<HTMLSelectElement>(null);
  // «Ver huecos libres» al editar: lo que había puesto al abrirlo.
  const [slotSearch, setSlotSearch] = useState<{
    date: string;
    appointmentTypeId: string;
  } | null>(() =>
    startWithSlots && initialValues
      ? {
          date: toDateInputValue(initialValues.scheduledAt),
          appointmentTypeId: initialValues.appointmentTypeId ?? "",
        }
      : null,
  );
  // La hora elegida se da como urgencia fuera de horario.
  const [pickedUrgent, setPickedUrgent] = useState(false);
  // Se decide al enviar: al guardar, initialValues ya trae la cita cambiada.
  const losesConfirmation = useRef(false);

  function confirmSaved(formData: FormData) {
    const field = (name: string) => String(formData.get(name) ?? "");
    const patientName = confirmationPatientName || field("patientDisplayName");
    const dateTime =
      field("date") && field("time")
        ? formatInClinicTimeZone(
            clinicLocalToUtcIso(field("date"), field("time")),
            { dateStyle: "medium", timeStyle: "short" },
          )
        : "";
    toast.success(
      `${initialValues ? "Cita actualizada" : "Cita creada"}${patientName ? ` para ${patientName}` : ""}${dateTime ? ` · ${dateTime}` : ""}.${losesConfirmation.current ? " Vuelve a estar Programada." : ""}`,
    );
  }

  // The browser's own "completa este campo" bubble (from the fields'
  // native `required`) is easy to miss — it's silent/invisible unless you
  // happen to be looking right at that field, doesn't match the app's own
  // red-text error styling used everywhere else (e.g. login), and behaves
  // inconsistently across browsers/mobile. `noValidate` on the <form>
  // below turns that off in favor of this explicit, visible check.
  const [clientFieldErrors, setClientFieldErrors] = useState<
    Record<string, string>
  >({});
  const [submittedBooking, setSubmittedBooking] = useState(booking);
  const [submitCount, setSubmitCount] = useState(0);
  const slotChanged = booking !== submittedBooking;
  const currentFieldErrors = useFieldErrors(
    formRef,
    state.fieldErrors,
    clientFieldErrors,
  );
  const fieldErrors = Object.fromEntries(
    Object.entries(currentFieldErrors).filter(
      ([field]) => !slotChanged || !SLOT_FIELDS.includes(field),
    ),
  );
  const formError = slotChanged ? undefined : state.error;
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  const [duration, setDuration] = useState(initialValues?.durationMinutes ?? 0);
  const [appointmentTypeId, setAppointmentTypeId] = useState(
    initialValues?.appointmentTypeId ?? "",
  );
  const [chosenPractitionerId, setPractitionerId] = useState(
    initialValues?.practitionerId ?? "",
  );
  const practitioners = booking ? booking.practitioners : editPractitioners;
  // Con otra hora pueden ser otros los que están libres: el elegido antes solo
  // sigue si es uno de ellos.
  const practitionerId = booking
    ? (booking.practitionerId ??
      (practitioners?.some((p) => p.id === chosenPractitionerId)
        ? chosenPractitionerId
        : ""))
    : chosenPractitionerId;

  function applySlot(picked: Booking) {
    const fill = (
      field: HTMLInputElement | HTMLSelectElement | null,
      value: string,
    ) => {
      if (!field) return;
      field.value = value;
      // Para que se quite el error que tuviera ese campo.
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    fill(dateInputRef.current, picked.dateKey);
    fill(timeInputRef.current, picked.time);
    fill(typeSelectRef.current, picked.appointmentTypeId ?? "");
    setAppointmentTypeId(picked.appointmentTypeId ?? "");
    setDuration(picked.durationMinutes);
    setPickedUrgent(!!picked.outOfHoursUrgent);
    if (picked.practitioners) {
      // Con varios libres se queda quien la llevaba, si es uno de ellos.
      setPractitionerId(
        picked.practitionerId ??
          (picked.practitioners.some((p) => p.id === practitionerId)
            ? practitionerId
            : ""),
      );
    }
    setSlotSearch(null);
    scheduleRefresh();
  }

  // Valida y, si todo está bien, envía sin que React vacíe el formulario si
  // la acción falla (ver keepValuesOnSubmit).
  const submitKeepingValues = keepValuesOnSubmit(formAction);

  function validateBeforeSubmit(e: React.FormEvent<HTMLFormElement>) {
    setSubmittedBooking(booking);
    setSubmitCount((count) => count + 1);
    // Buscador de paciente (PatientPicker): escribir el nombre no basta, hay
    // que pinchar el resultado. Se avisa al momento y junto al buscador.
    const submitted = new FormData(e.currentTarget);
    if (
      submitted.get("mode") === "existing" &&
      submitted.has("patientId") &&
      !String(submitted.get("patientId")).trim()
    ) {
      e.preventDefault();
      setClientFieldErrors({ patientSearch: CHOOSE_PATIENT });
      return;
    }
    if (practitioners != null && !practitionerId) {
      e.preventDefault();
      setClientFieldErrors({
        practitionerId: "Selecciona un profesional antes de guardar.",
      });
      document.getElementById("practitionerId")?.focus();
      return;
    }
    if (!dateInputRef.current?.value || !timeInputRef.current?.value) {
      e.preventDefault();
      setClientFieldErrors({
        ...(!dateInputRef.current?.value
          ? { date: "Indica la fecha de la cita." }
          : {}),
        ...(!timeInputRef.current?.value
          ? { time: "Indica la hora de la cita." }
          : {}),
      });
      (dateInputRef.current?.value
        ? timeInputRef.current
        : dateInputRef.current
      )?.focus();
      return;
    }
    setClientFieldErrors({});
    // El servidor devuelve a «Programada» una cita confirmada que cambia de
    // hora, salvo que se elija otro estado a la vez.
    losesConfirmation.current =
      initialValues?.status === "confirmed" &&
      new FormData(e.currentTarget).get("status") === "confirmed" &&
      new Date(
        clinicLocalToUtcIso(
          dateInputRef.current.value,
          timeInputRef.current.value,
        ),
      ).getTime() !== new Date(initialValues.scheduledAt).getTime();
    submitKeepingValues(e);
  }

  useEffect(() => {
    if (state.success) {
      captureBaseline();
      onSuccessRef.current?.();
    }
  }, [state, captureBaseline]);

  useEffect(() => {
    focusFirstFieldError(formRef.current, {
      ...(state.fieldErrors ?? {}),
      ...clientFieldErrors,
    });
  }, [state.fieldErrors, clientFieldErrors, formRef]);

  const practitionerField = practitioners != null && (
    <div className="space-y-2">
      <Label htmlFor="practitionerId">Profesional</Label>
      <NativeSelect
        id="practitionerId"
        name="practitionerId"
        required
        value={practitionerId}
        onChange={(e) => setPractitionerId(e.target.value)}
        disabled={pending}
        aria-invalid={!!fieldErrors.practitionerId}
        aria-describedby={
          fieldErrors.practitionerId ? "practitionerId-error" : undefined
        }
      >
        <option value="" disabled>
          Selecciona un profesional
        </option>
        {practitioners.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </NativeSelect>
      {fieldErrors.practitionerId && (
        <p id="practitionerId-error" className="text-xs text-destructive">
          {fieldErrors.practitionerId}
        </p>
      )}
    </div>
  );

  const dateTimeField = (
    <div className="grid grid-cols-12 gap-4">
      <div className="col-span-6 min-w-0 space-y-2">
        <Label htmlFor="date">Fecha</Label>
        <Input
          ref={dateInputRef}
          onChange={() => setPickedUrgent(false)}
          id="date"
          name="date"
          type="date"
          defaultValue={
            initialValues
              ? toDateInputValue(initialValues.scheduledAt)
              : undefined
          }
          required
          disabled={pending}
          aria-invalid={!!fieldErrors.date}
          aria-describedby={fieldErrors.date ? "date-error" : undefined}
        />
        {fieldErrors.date && (
          <p id="date-error" className="text-xs text-destructive">
            {fieldErrors.date}
          </p>
        )}
      </div>
      <div className="col-span-6 min-w-0 space-y-2">
        <Label htmlFor="time">Hora</Label>
        <Input
          ref={timeInputRef}
          onChange={() => setPickedUrgent(false)}
          id="time"
          name="time"
          type="time"
          defaultValue={
            initialValues
              ? toTimeInputValue(initialValues.scheduledAt)
              : undefined
          }
          required
          disabled={pending}
          aria-invalid={!!fieldErrors.time}
          aria-describedby={fieldErrors.time ? "time-error" : undefined}
        />
        {fieldErrors.time && (
          <p id="time-error" className="text-xs text-destructive">
            {fieldErrors.time}
          </p>
        )}
      </div>
      {initialValues && (
        <div className="col-span-12 space-y-2">
          <Button
            ref={slotButtonRef}
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() =>
              setSlotSearch({
                date: dateInputRef.current?.value ?? "",
                appointmentTypeId,
              })
            }
          >
            <CalendarDaysIcon data-icon="inline-start" />
            Ver huecos libres
          </Button>
          {pickedUrgent && (
            <>
              <input type="hidden" name="outOfHoursUrgent" value="true" />
              <p role="status" className="text-xs text-muted-foreground">
                Se guardará como urgencia fuera de horario.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );

  // Con un tipo del catálogo, la duración es la suya. Uno que ya salió no
  // dice cuánto dura: se elige como sin tipo.
  const appointmentType = appointmentTypes.find(
    (t) => t.id === appointmentTypeId,
  );
  const durationPicker = (
    <fieldset disabled={pending} className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Duración</legend>
      <DurationPicker
        options={durationOptions}
        value={duration}
        onChange={setDuration}
      />
    </fieldset>
  );
  const durationField = (
    <div className="min-w-0 space-y-2">
      {appointmentType ? (
        <TypeDuration
          key={appointmentType.id}
          type={appointmentType}
          minutes={duration}
          onReset={() => setDuration(appointmentType.durationMinutes)}
        >
          {durationPicker}
        </TypeDuration>
      ) : (
        durationPicker
      )}
      <input type="hidden" name="durationMinutes" value={duration} />
      {fieldErrors.durationMinutes && (
        <p role="alert" className="text-xs text-destructive">
          {fieldErrors.durationMinutes}
        </p>
      )}
    </div>
  );

  // El tipo de la cita. Elegir uno pone su duración. Uno que ya salió del
  // catálogo se conserva.
  const currentTypeRetired =
    !!initialValues?.appointmentTypeId &&
    !appointmentTypes.some((t) => t.id === initialValues.appointmentTypeId);
  const typeField = (appointmentTypes.length > 0 ||
    !!initialValues?.appointmentTypeId) && (
    <div className="space-y-2">
      <Label htmlFor="appointmentTypeId">Tipo de cita</Label>
      <NativeSelect
        ref={typeSelectRef}
        id="appointmentTypeId"
        name="appointmentTypeId"
        value={appointmentTypeId}
        onChange={(e) => {
          setAppointmentTypeId(e.target.value);
          const chosen = appointmentTypes.find((t) => t.id === e.target.value);
          if (chosen) setDuration(chosen.durationMinutes);
        }}
        disabled={pending}
        aria-invalid={!!fieldErrors.appointmentTypeId}
        aria-describedby={
          fieldErrors.appointmentTypeId ? "appointmentTypeId-error" : undefined
        }
      >
        <option value="">Sin tipo</option>
        {currentTypeRetired && (
          <option value={initialValues.appointmentTypeId!}>
            {initialValues.appointmentTypeName ?? "Tipo retirado"}
          </option>
        )}
        {appointmentTypes.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} · {t.durationMinutes} min
          </option>
        ))}
      </NativeSelect>
      {fieldErrors.appointmentTypeId && (
        <p id="appointmentTypeId-error" className="text-xs text-destructive">
          {fieldErrors.appointmentTypeId}
        </p>
      )}
    </div>
  );

  const statusField = showStatus && (
    <div className="space-y-2">
      <Label htmlFor="status">Estado</Label>
      <NativeSelect
        id="status"
        name="status"
        defaultValue={initialValues?.status}
        disabled={pending}
        className="w-auto"
        aria-invalid={!!fieldErrors.status}
        aria-describedby={fieldErrors.status ? "status-error" : undefined}
      >
        {APPOINTMENT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {APPOINTMENT_STATUS_LABELS[s]}
          </option>
        ))}
      </NativeSelect>
      {fieldErrors.status && (
        <p id="status-error" className="text-xs text-destructive">
          {fieldErrors.status}
        </p>
      )}
    </div>
  );

  const notesField = (
    <div className="space-y-2">
      <Label htmlFor="notes">Notas</Label>
      <Textarea
        id="notes"
        name="notes"
        defaultValue={initialValues?.notes ?? ""}
        disabled={pending}
        rows={2}
        aria-invalid={!!fieldErrors.notes}
        aria-describedby={fieldErrors.notes ? "notes-error" : undefined}
      />
      {fieldErrors.notes && (
        <p id="notes-error" className="text-xs text-destructive">
          {fieldErrors.notes}
        </p>
      )}
    </div>
  );

  const footer = (
    <div
      className={cn(
        "flex items-center gap-4",
        booking && "justify-between border-t pt-4",
      )}
    >
      {formError && (
        <p className="text-sm text-destructive" role="alert">
          {formError}
        </p>
      )}
      <div className={cn("flex gap-2", booking && "ml-auto")}>
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
        )}
        <Button type="submit" disabled={pending} className="w-fit">
          {pending ? (
            "Guardando..."
          ) : (
            <>
              {submitIcon}
              {submitLabel}
            </>
          )}
        </Button>
      </div>
    </div>
  );

  if (booking) {
    // Elegible solo si llegó sin decidir: varios están libres a esa hora.
    const choosesPractitioner =
      practitioners != null && !booking.practitionerId;
    const practitionerLabel = practitioners?.find(
      (p) => p.id === practitionerId,
    )?.label;
    const [hours, minutes] = booking.time.split(":").map(Number);
    const endMinutes = hours * 60 + minutes + booking.durationMinutes;
    const endTime = `${String(Math.floor(endMinutes / 60) % 24).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
    const details: [string, string][] = [
      ...(confirmationPatientName
        ? [["Paciente", confirmationPatientName] as [string, string]]
        : []),
      [
        "Día",
        parseDateKey(booking.dateKey).toLocaleDateString("es-ES", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
      ],
      ["Hora", `${booking.time} – ${endTime}`],
      ...(booking.appointmentTypeName
        ? [["Tipo de cita", booking.appointmentTypeName] as [string, string]]
        : []),
      ["Duración", `${booking.durationMinutes} min`],
      ...(booking.outOfHoursUrgent
        ? [["Tipo", "Urgencia fuera de horario"] as [string, string]]
        : []),
      ...(practitioners != null
        ? [
            ["Profesional", practitionerLabel ?? "Por elegir"] as [
              string,
              string,
            ],
          ]
        : []),
    ];
    // Estos campos no se ven, así que su error (la hora se acaba de ocupar,
    // por ejemplo) se enseña junto al resumen.
    const slotErrors = new Set(
      [
        fieldErrors.date,
        fieldErrors.time,
        fieldErrors.durationMinutes,
        fieldErrors.appointmentTypeId,
        choosesPractitioner ? undefined : fieldErrors.practitionerId,
      ].filter(Boolean),
    );

    return (
      <form
        ref={formRef}
        onSubmit={validateBeforeSubmit}
        onInputCapture={onInputCapture}
        onChangeCapture={onChangeCapture}
        onClickCapture={onClickCapture}
        noValidate
        className="flex min-h-0 flex-1 flex-col"
      >
        <input
          ref={dateInputRef}
          type="hidden"
          name="date"
          value={booking.dateKey}
        />
        <input
          ref={timeInputRef}
          type="hidden"
          name="time"
          value={booking.time}
        />
        <input
          type="hidden"
          name="durationMinutes"
          value={booking.durationMinutes}
        />
        {practitioners != null && !choosesPractitioner && (
          <input type="hidden" name="practitionerId" value={practitionerId} />
        )}
        {booking.outOfHoursUrgent && (
          <input type="hidden" name="outOfHoursUrgent" value="true" />
        )}
        {booking.appointmentTypeId && (
          <input
            type="hidden"
            name="appointmentTypeId"
            value={booking.appointmentTypeId}
          />
        )}
        <div className="grid flex-1 gap-5 overflow-y-auto px-1 pt-1 pb-4 sm:grid-cols-12">
          <div className="h-fit min-w-0 space-y-3 rounded-lg bg-muted p-4 text-sm sm:col-span-4">
            <dl className="grid grid-cols-12 gap-3">
              {details.map(([term, value]) => (
                <div key={term} className="col-span-6 min-w-0 sm:col-span-12">
                  <dt className="text-xs text-muted-foreground">{term}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {[...slotErrors].map((message) => (
              <p key={message} role="alert" className="text-destructive">
                {message}
              </p>
            ))}
          </div>
          <div className="min-w-0 space-y-4 sm:col-span-8">
            {choosesPractitioner && practitionerField}
            <PatientFieldsContext.Provider
              value={{
                fieldErrors,
                createdPatient: state.createdPatient,
                submitCount,
              }}
            >
              {children}
            </PatientFieldsContext.Provider>
            {notesField}
          </div>
        </div>
        {footer}
      </form>
    );
  }

  return (
    <>
      <form
        ref={formRef}
        onSubmit={validateBeforeSubmit}
        onInputCapture={onInputCapture}
        onChangeCapture={onChangeCapture}
        onClickCapture={onClickCapture}
        noValidate
        className="grid max-w-md gap-4"
      >
        {practitionerField}
        {dateTimeField}
        {typeField}
        {durationField}
        {statusField}
        {notesField}
        {footer}
      </form>
      {/* Fuera del <form>: el buscador de huecos lleva el suyo («Otra hora»). */}
      {initialValues && (
        <ChooseSlotDialog
          open={slotSearch !== null}
          onOpenChange={(open) => {
            if (!open) setSlotSearch(null);
          }}
          appointmentId={initialValues.id}
          practitioners={practitioners}
          date={slotSearch?.date ?? ""}
          practitionerId={practitionerId}
          duration={duration}
          appointmentTypeId={slotSearch?.appointmentTypeId}
          onPick={applySlot}
          returnFocus={() => slotButtonRef.current?.focus()}
        />
      )}
    </>
  );
}
