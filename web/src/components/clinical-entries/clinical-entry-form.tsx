"use client";

import { AttachmentsPanel } from "@/components/clinical-entries/attachments-panel";
import { CancelConsultaDialog } from "@/components/clinical-entries/cancel-consulta-dialog";
import {
  SignConsultationDialog,
  type SignSummaryItem,
} from "@/components/clinical-entries/sign-consultation-dialog";
import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { ComponentProps, FormEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useDraftScope } from "@/components/layout/draft-scope";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import type {
  ClinicalEntryFormState,
  DraftSaveResult,
  DraftValues,
} from "@/lib/actions/clinical-entries";
import {
  buildDraftKey,
  purgeStaleDrafts,
  readDraft,
  removeDraft,
  writeDraft,
  type StoredDraft,
} from "@/lib/drafts";
import {
  clinicDateTimeInputValue,
  formatInClinicTimeZone,
} from "@/lib/clinic-time";
import type { ClinicalEntry } from "@/lib/types";
import { stripHtml } from "@/lib/utils";
import {
  ALL_CONSULTATION_FIELDS,
  DEFAULT_CONSULTATION_TEMPLATE,
  FIELD_KIND,
  fieldLabel,
  visibleFields,
  type ConsultationField,
  type ConsultationTemplate,
} from "@/lib/consultation-template";

interface ClinicalEntryFormProps {
  // Plantilla de consulta de la clínica (GET /settings/consultation-template):
  // qué campos se pintan y cómo se llaman. Sin ella, la de siempre (ORL).
  template?: ConsultationTemplate;
  // Campos marcados para la clínica; sin ellos, los de la plantilla.
  enabledFields?: ConsultationField[];
  // Nombres ya usados en "Profesional que lo envía", para sugerirlos al escribir.
  referringDoctorSuggestions?: string[];
  action: (
    prevState: ClinicalEntryFormState,
    formData: FormData,
  ) => Promise<ClinicalEntryFormState>;
  // Valores de partida: el borrador que se sigue escribiendo. Ausente en el
  // alta.
  initialValues?: ClinicalEntry;
  submitLabel?: string;
  // Llamado tras un guardado correcto — lo usa el diálogo de edición para
  // cerrarse solo, igual que AppointmentForm.
  onSuccess?: () => void;
  // Identifica este formulario en concreto para el autoguardado (p.ej.
  // distinto por paciente en alta, por entrada en edición); la clave final
  // añade clínica y usuario (ver DraftScopeProvider). Sin esto no hay
  // autoguardado. Ver motivación en el comentario de más abajo, junto a
  // DRAFT_TTL_MS.
  draftKey?: string;
  // Paciente al que pertenece la consulta; con él se muestran los archivos
  // adjuntos (en el alta, en el borrador y al editar). Sin él, no hay adjuntos.
  attachmentsPatientId?: string;
  // Borrador guardado en el servidor: aparece en la ficha del paciente con la
  // etiqueta "Borrador" para seguir desde cualquier ordenador (visible solo
  // para su autor y los administradores; con contenido no caduca nunca).
  // Solo para altas — editar una consulta ya firmada no lo usa, y sigue con el
  // autoguardado local de arriba. Las acciones llegan por props (ya ligadas al
  // paciente) para no acoplar el formulario a ellas.
  serverDraft?: {
    // Id de un borrador ya existente (página del borrador). En el alta no hay:
    // el primer autoguardado lo crea.
    draftId?: string;
    // Último guardado de ese borrador, para enseñarlo junto a los botones
    // desde el principio y no solo tras el siguiente autoguardado.
    savedAt?: string | null;
    save: (
      draftId: string | null,
      values: DraftValues,
    ) => Promise<DraftSaveResult>;
    // Firma el borrador creado mientras se escribía el alta. Mientras no exista
    // borrador se usa `action`, que crea la consulta directamente.
    finalize?: (
      draftId: string,
      prevState: ClinicalEntryFormState,
      formData: FormData,
    ) => Promise<ClinicalEntryFormState>;
    // Borra el borrador (y sus adjuntos) del servidor. Lo usa «Descartar
    // consulta» en el alta (ver cancelHref).
    discard?: (draftId: string) => Promise<{ error?: string }>;
  };
  // Solo en el alta: con él aparece «Descartar consulta», que vuelve aquí
  // borrando el borrador del servidor y la copia local (pide confirmar si hay
  // algo que perder). No se llama «Cancelar»: quien lo pulsaba creyendo que
  // solo salía perdía lo escrito. Si hay onCancel, manda onCancel.
  cancelHref?: string;
  // Con borrador en el servidor: el botón de guardar el borrador pasa a ser
  // «Guardar y salir», que espera a que el servidor lo tenga, lo dice y vuelve
  // aquí. Si no se pudo guardar, se queda en la consulta con el motivo a la
  // vista. Sin él, el botón es «Guardar borrador» y no sale.
  exitHref?: string;
  // Con él aparece "Cancelar" junto a guardar (panel lateral de la ficha).
  onCancel?: () => void;
  // Selector «Profesional responsable» (solo en el alta y en el borrador: una
  // consulta firmada no cambia de responsable). Viene de
  // GET /patients/:id/clinical-entries/responsible-options: quién puede serlo
  // y cuál dejar elegido (el de la cita de hoy, o el usuario si pasa
  // consulta). Se envía como practitionerId; la API vuelve a comprobarlo.
  responsible?: ResponsibleField;
  // Dónde pintar los botones (guardar/cancelar) en vez de al final del
  // formulario: el pie fijo del panel de la consulta. null mientras ese
  // contenedor aún no está montado. El botón de guardar sigue enviando este
  // formulario por su atributo `form`.
  actionsContainer?: HTMLElement | null;
  // Firma (fase 2): con ella el botón principal es «Finalizar y firmar», pide
  // confirmar con un resumen y solo se ofrece si el responsable elegido es
  // quien está usando el formulario (firma solo el responsable, con su propia
  // cuenta); si no, explica quién firma. La API vuelve a comprobarlo.
  signing?: { currentUserId: string | null };
  // Las alergias del paciente, para el resumen de antes de firmar.
  patientAllergies?: ComponentProps<typeof SignConsultationDialog>["allergies"];
}

const initialState: ClinicalEntryFormState = {};

export interface ResponsibleField {
  options: { id: string; label: string }[];
  defaultId: string | null;
  // Por qué está elegido el que está: la cita del paciente o el propio usuario.
  source: "cita" | "usuario" | null;
  // Con él, el selector no se puede cambiar y se explica por qué: el borrador
  // ya tiene responsable y quien lo usa no es quien lo escribe (solo un
  // administrador lo reasigna).
  lockedHint?: string;
}

function responsibleHint(field: ResponsibleField, chosen: string): string {
  if (field.lockedHint) return field.lockedHint;
  if (!chosen) {
    return "No hay cita de este paciente hoy y tú no pasas consulta: elige quién es el profesional responsable.";
  }
  if (chosen === field.defaultId && field.source === "cita") {
    return "Es el profesional de la cita de hoy. Cámbialo si la consulta la pasa otra persona.";
  }
  return "La consulta queda a su nombre; tú constas como quien la escribe si eres otra persona.";
}

// Un profesional escribiendo una consulta larga puede tardar más de lo que
// dura la sesión (1h) — si caduca a media escritura, la redirección a
// login se lleva por delante todo lo no guardado. Este autoguardado es la
// red de seguridad: cada AUTOSAVE_INTERVAL_MS, al ocultarse la pestaña, al
// irse de la página y al desmontarse el formulario se vuelca el formulario
// entero a localStorage, y si al volver a abrir este mismo formulario hay un
// borrador reciente, se ofrece recuperarlo. DRAFT_TTL_MS descarta
// borradores viejos para no resucitar algo que ya no tiene sentido y para
// no dejar texto clínico más de una jornada en un ordenador compartido.
const AUTOSAVE_INTERVAL_MS = 15_000;
const DRAFT_TTL_MS = 8 * 60 * 60 * 1000;
// Un borrador recién dejado (típicamente: la sesión acaba de caducar y la
// persona está volviendo a entrar para seguir) se aplica solo, sin pedir
// confirmación — es lo más práctico, y el riesgo de pisar algo que no
// reconozcan como suyo es mínimo tan reciente. Uno más viejo (otra
// pestaña/dispositivo olvidado, por ejemplo) sí se pregunta primero. Ver
// pendingDraft vs. autoAppliedDraft más abajo.
const AUTO_APPLY_THRESHOLD_MS = 10 * 60 * 1000;

// Todos los campos de consulta viven siempre en el estado (y en el borrador),
// se pinten o no: así un borrador o una edición nunca pierde un valor de un
// campo que la plantilla de esta clínica no muestra.
type FormValues = { visitDate: string } & Record<ConsultationField, string>;

type ClinicalEntryDraft = StoredDraft<Partial<FormValues>>;

const TEXT_FIELDS = ALL_CONSULTATION_FIELDS;

function initialTexts(
  initialValues?: ClinicalEntry,
): Omit<FormValues, "visitDate"> {
  return Object.fromEntries(
    TEXT_FIELDS.map((field) => [field, initialValues?.[field] ?? ""]),
  ) as Omit<FormValues, "visitDate">;
}

const FIELD_ORDER = ["visitDate", ...TEXT_FIELDS] as const;

// Huella de los valores para saber si el servidor ya tiene lo último escrito.
function snapshot(values: FormValues): string {
  return JSON.stringify(FIELD_ORDER.map((name) => values[name]));
}

// El editor de texto enriquecido devuelve "<p></p>" para un campo vacío.
function normalizeText(value: string): string {
  return value === "<p></p>" ? "" : value;
}

// Sin nada escrito que valga la pena guardar (solo la fecha por defecto, o
// lo mismo que ya hay guardado en el servidor): no se crea ni se pisa ningún
// borrador.
function isPristine(
  values: FormValues,
  initial: Omit<FormValues, "visitDate">,
): boolean {
  return TEXT_FIELDS.every(
    (name) => normalizeText(values[name]) === normalizeText(initial[name]),
  );
}

function formatDraftTime(savedAt: number): string {
  return new Date(savedAt).toLocaleString("es-ES", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// "YYYY-MM-DDTHH:MM" en la hora de la clínica, lo que pide un input
// datetime-local y lo que las acciones vuelven a convertir con
// clinicDateTimeLocalToUtcIso: la misma hora al guardar, ver y editar, esté
// donde esté el navegador.
function toDateTimeInputValue(d: Date): string {
  return clinicDateTimeInputValue(d.toISOString());
}

// «2026-12-17T10:30» (lo que guarda el input) → «17/12/2026 a las 10:30».
function readableVisitDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(value);
  if (!match) return value;
  const [, year, month, day, time] = match;
  return `${day}/${month}/${year} a las ${time}`;
}

// Lo que se va a firmar: los campos con texto, en el orden del formulario.
function signSummary(
  template: ConsultationTemplate,
  fields: ConsultationField[],
  values: Record<ConsultationField, string>,
): SignSummaryItem[] {
  return fields.flatMap((field) => {
    const text = (
      FIELD_KIND[field] === "rich" ? stripHtml(values[field]) : values[field]
    ).trim();
    return text ? [{ label: fieldLabel(template, field), text }] : [];
  });
}

export function ClinicalEntryForm({
  template = DEFAULT_CONSULTATION_TEMPLATE,
  enabledFields,
  referringDoctorSuggestions = [],
  action,
  initialValues,
  submitLabel = "Guardar consulta",
  onSuccess,
  draftKey,
  attachmentsPatientId,
  serverDraft,
  cancelHref,
  exitHref,
  onCancel,
  actionsContainer,
  responsible,
  signing,
  patientAllergies,
}: ClinicalEntryFormProps) {
  const formId = useId();
  // «Cambiar fecha o profesional» (ver visitDetailsMissing más abajo). Si se
  // abre porque falta el responsable, sigue abierto al elegirlo: plegarlo
  // entonces dejaría al usuario sin el campo que estaba usando.
  const [visitDetailsOpen, setVisitDetailsOpen] = useState(
    () =>
      !!responsible &&
      !(initialValues?.practitionerUserId ?? responsible.defaultId),
  );
  // Id del borrador en el servidor: el de la página del borrador, o el que crea
  // el primer autoguardado de un alta. Con él, "Finalizar y firmar" firma ESE
  // borrador en vez de crear una consulta aparte y dejarlo huérfano.
  const draftIdRef = useRef<string | null>(serverDraft?.draftId ?? null);
  const serverDraftRef = useRef(serverDraft);
  useEffect(() => {
    serverDraftRef.current = serverDraft;
  });
  const submitAction = useCallback(
    async (prevState: ClinicalEntryFormState, formData: FormData) => {
      const id = draftIdRef.current;
      const finalize = serverDraftRef.current?.finalize;
      return id && finalize
        ? finalize(id, prevState, formData)
        : action(prevState, formData);
    },
    [action],
  );
  const [state, formAction, pending] = useActionState(
    submitAction,
    initialState,
  );
  const pathname = usePathname();
  const router = useRouter();
  const scope = useDraftScope();
  // Sin usuario identificado no hay autoguardado: mejor ninguno que uno cuya
  // clave pueda mezclar a dos personas en el mismo ordenador.
  const storageKey =
    draftKey && scope ? buildDraftKey(scope, draftKey) : undefined;

  // Todos los campos son controlados. Con campos no controlados (defaultValue)
  // React 19 los vaciaba al terminar la acción de guardado, también cuando
  // fallaba — sesión caducada incluida — y además no se podían leer del
  // FormData mientras el formulario estaba deshabilitado (pending). Con
  // estado propio, ni el reset ni `disabled` pueden perder lo escrito.
  const [values, setValues] = useState<FormValues>(() => ({
    visitDate: "",
    ...initialTexts(initialValues),
  }));
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  }, [values]);
  const initialRef = useRef(initialTexts(initialValues));

  const setField = useCallback(
    (name: keyof FormValues, value: string) =>
      setValues((v) => ({ ...v, [name]: value })),
    [],
  );

  // Borrador encontrado al montar, pendiente de que la persona decida
  // restaurarlo o descartarlo — null una vez resuelto (en cualquiera de
  // los dos sentidos) o si nunca hubo ninguno. Solo para borradores con
  // más de AUTO_APPLY_THRESHOLD_MS; uno más reciente va directo a
  // autoAppliedDraft sin pasar por aquí.
  const [pendingDraft, setPendingDraft] = useState<ClinicalEntryDraft | null>(
    null,
  );
  // Mientras haya un borrador pendiente de decidir, el autoguardado NO
  // escribe: el formulario aún está vacío y pisaría justo el borrador que se
  // está ofreciendo (y le renovaría la fecha).
  const pendingDraftRef = useRef(false);
  // Borrador ya aplicado solo, sin pedir confirmación — distinto de
  // pendingDraft en que el formulario ya tiene este contenido ahora mismo;
  // "Descartar" aquí significa deshacerlo y volver a initialValues, no
  // simplemente ignorar una oferta.
  const [autoAppliedDraft, setAutoAppliedDraft] =
    useState<ClinicalEntryDraft | null>(null);
  // La consulta ya se guardó bien: el borrador sobra y nada debe volver a
  // escribirlo (ni el intervalo ni la limpieza al desmontar).
  const settledRef = useRef(false);
  // No se pudo escribir el borrador (almacenamiento lleno o bloqueado).
  const [draftFailed, setDraftFailed] = useState(false);
  // Sincronización con el borrador del servidor (solo si hay `serverDraft`).
  // lastSyncedRef: huella de lo último que el servidor ya tiene — evita volver a
  // enviarlo y evita duplicarlo en localStorage. syncRef: la petición en vuelo,
  // para no solapar dos y para que "Finalizar y firmar" espere a que termine.
  const [serverSavedAt, setServerSavedAt] = useState<string | null>(
    serverDraft?.savedAt ?? null,
  );
  // Profesional responsable elegido (ver `responsible`). Va aparte de los
  // campos de texto: no entra en la copia local ni en el aviso de cambios.
  const [practitionerId, setPractitionerId] = useState(
    initialValues?.practitionerUserId ?? responsible?.defaultId ?? "",
  );
  const practitionerIdRef = useRef(practitionerId);
  practitionerIdRef.current = practitionerId;
  // Si el responsable cambia en el servidor (un administrador reasigna y la
  // página se refresca), el formulario lo adopta: si no, el siguiente
  // autoguardado mandaría el anterior.
  const serverPractitionerId = initialValues?.practitionerUserId;
  useEffect(() => {
    if (!serverPractitionerId) return;
    practitionerIdRef.current = serverPractitionerId;
    setPractitionerId(serverPractitionerId);
  }, [serverPractitionerId]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const lastSyncedRef = useRef<string | null>(null);
  const syncRef = useRef<Promise<void> | null>(null);
  const submittingRef = useRef(false);
  // Creación de borrador en curso por ensureDraftId (un adjunto lo pide antes
  // de que haya borrador): compartida para que dos llamadas no creen dos.
  const ensureRef = useRef<Promise<string | null> | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const saveDraftNow = useCallback(() => {
    if (!storageKey || settledRef.current || pendingDraftRef.current) return;
    if (isPristine(valuesRef.current, initialRef.current)) return;
    // Lo que el servidor ya tiene no se duplica en este navegador: texto
    // clínico en claro en localStorage solo mientras haga falta como respaldo.
    if (lastSyncedRef.current === snapshot(valuesRef.current)) return;
    const ok = writeDraft(storageKey, valuesRef.current);
    setDraftFailed(!ok);
  }, [storageKey]);

  const syncToServer = useCallback((): Promise<void> => {
    const sd = serverDraftRef.current;
    if (!sd || settledRef.current || pendingDraftRef.current)
      return Promise.resolve();
    if (syncRef.current) return syncRef.current;
    // No crear un segundo borrador mientras otro se está creando.
    // Si falla, ya lo avisa el panel de adjuntos, que es quien lo pidió.
    if (ensureRef.current)
      return ensureRef.current.then(
        () => undefined,
        () => undefined,
      );
    const values = valuesRef.current;
    const snap = snapshot(values);
    if (snap === lastSyncedRef.current) return Promise.resolve();
    // Un alta sin borrador todavía no crea uno vacío: espera a que haya algo escrito.
    if (!draftIdRef.current && isPristine(values, initialRef.current))
      return Promise.resolve();

    setSavingDraft(true);
    const run = sd
      .save(draftIdRef.current, {
        ...values,
        practitionerId: practitionerIdRef.current || undefined,
      })
      .then((res) => {
        if (res.id) {
          draftIdRef.current = res.id;
          lastSyncedRef.current = snap;
          setServerSavedAt(res.savedAt ?? new Date().toISOString());
          setSyncError(null);
          // El servidor ya tiene lo último: sobra la copia local, salvo que se
          // haya seguido escribiendo mientras tanto.
          if (snapshot(valuesRef.current) === snap) removeDraft(storageKey);
        } else {
          setSyncError(
            res.sessionExpired
              ? "Tu sesión ha caducado: lo escrito se conserva en este dispositivo y se subirá al volver a entrar."
              : (res.error ?? "No se pudo guardar el borrador en el servidor."),
          );
        }
      })
      .catch(() =>
        setSyncError("No se pudo guardar el borrador en el servidor."),
      )
      .finally(() => {
        syncRef.current = null;
        setSavingDraft(false);
      });
    syncRef.current = run;
    return run;
  }, [storageKey]);

  // Un archivo necesita una consulta a la que colgarse: en un alta sin borrador
  // todavía se crea ahora (aunque no haya nada escrito) y queda como el borrador
  // que luego firma "Finalizar y firmar".
  const ensureDraftId = useCallback((): Promise<string | null> => {
    if (draftIdRef.current) return Promise.resolve(draftIdRef.current);
    if (!serverDraftRef.current) return Promise.resolve(null);
    if (ensureRef.current) return ensureRef.current;
    const run = (async () => {
      if (syncRef.current) await syncRef.current;
      if (draftIdRef.current) return draftIdRef.current;
      // «Cancelar» ya está descartando: no crear nada nuevo.
      const sd = serverDraftRef.current;
      if (!sd || settledRef.current) return null;
      const res = await sd.save(null, {
        ...valuesRef.current,
        practitionerId: practitionerIdRef.current || undefined,
      });
      if (!res.id) return null;
      draftIdRef.current = res.id;
      setServerSavedAt(res.savedAt ?? new Date().toISOString());
      return res.id;
    })().finally(() => {
      ensureRef.current = null;
    });
    ensureRef.current = run;
    return run;
  }, []);

  function handleCancelClick() {
    if (submittingRef.current || !cancelHref) return;
    // Sin nada que perder: salir sin más. No se toca la copia local, que
    // puede ser una que se está ofreciendo recuperar.
    if (
      isPristine(valuesRef.current, initialRef.current) &&
      !draftIdRef.current &&
      !syncRef.current &&
      !ensureRef.current
    ) {
      router.push(cancelHref);
      return;
    }
    setCancelError(null);
    setCancelOpen(true);
  }

  async function discardAndLeave() {
    if (!cancelHref) return;
    setDiscarding(true);
    setCancelError(null);
    // Antes de esperar nada: desde aquí ni el intervalo ni la limpieza al
    // desmontar pueden volver a crear el borrador, en el servidor o en local.
    settledRef.current = true;
    let error: string | undefined;
    try {
      if (syncRef.current) await syncRef.current;
      if (ensureRef.current) await ensureRef.current;
      const id = draftIdRef.current;
      if (id) error = (await serverDraftRef.current?.discard?.(id))?.error;
    } catch {
      error = "No se pudo descartar el borrador.";
    }
    if (error) {
      settledRef.current = false;
      setCancelError(error);
      setDiscarding(false);
      return;
    }
    if (!pendingDraftRef.current) removeDraft(storageKey);
    router.push(cancelHref);
  }

  // «Guardar y salir»: solo sale cuando el servidor tiene lo escrito (o no hay
  // nada que guardar). Si el guardado falla se queda aquí: el motivo ya está
  // junto a los botones (syncError) y la copia local sigue en este dispositivo.
  async function saveAndLeave() {
    if (!exitHref || submittingRef.current || leaving) return;
    setLeaving(true);
    saveDraftNow();
    try {
      // Un guardado en curso puede llevar un texto anterior: se espera y se
      // vuelve a pedir, para que lo que suba sea lo último.
      if (syncRef.current) await syncRef.current;
      if (ensureRef.current) await ensureRef.current.catch(() => null);
      await syncToServer();
    } catch {
      setSyncError("No se pudo guardar el borrador en el servidor.");
    }
    const saved = lastSyncedRef.current === snapshot(valuesRef.current);
    const nothingToSave =
      !draftIdRef.current && isPristine(valuesRef.current, initialRef.current);
    if (!saved && !nothingToSave) {
      setLeaving(false);
      return;
    }
    if (saved) toast.success("Borrador guardado.");
    router.push(exitHref);
  }

  function applyDraft(draft: ClinicalEntryDraft) {
    setValues((v) => ({ ...v, ...draft.fields }));
  }

  function resetToInitialValues() {
    setValues({
      ...initialTexts(initialValues),
      visitDate: toDateTimeInputValue(
        initialValues ? new Date(initialValues.visitDate) : new Date(),
      ),
    });
  }

  function acceptPendingDraft() {
    if (pendingDraft) applyDraft(pendingDraft);
    pendingDraftRef.current = false;
    setPendingDraft(null);
  }

  function discardPendingDraft() {
    removeDraft(storageKey);
    pendingDraftRef.current = false;
    setPendingDraft(null);
  }

  function discardAutoApplied() {
    removeDraft(storageKey);
    resetToInitialValues();
    setAutoAppliedDraft(null);
  }

  // Resultado de la acción: guardado correcto → fuera el borrador y, en el
  // alta, navegar a la consulta creada (la acción ya no hace redirect, ver
  // ClinicalEntryFormState.redirectTo). Un error deja el formulario tal cual
  // y fuerza un volcado inmediato del borrador por si la persona cierra la
  // pestaña en vez de reintentar.
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    if (state.success || state.redirectTo) {
      settledRef.current = true;
      removeDraft(storageKey);
      if (state.redirectTo) router.push(state.redirectTo);
      else onSuccessRef.current?.();
    } else if (state.error) {
      saveDraftNow();
    }
  }, [state, storageKey, router, saveDraftNow]);

  // Set imperatively after mount, not via initial state: both "now" and
  // the clinic-local reading of initialValues.visitDate only mean
  // anything in the browser's own clock/timezone, so neither can be
  // computed during the server render without risking a hydration
  // mismatch against whatever the client then computes a moment later.
  useEffect(() => {
    const initialDate = toDateTimeInputValue(
      initialValues ? new Date(initialValues.visitDate) : new Date(),
    );
    setValues((v) => (v.visitDate ? v : { ...v, visitDate: initialDate }));
    // En la página de un borrador existente, lo que se acaba de cargar YA está
    // en el servidor: sin esto, abrirlo lo reenviaría y renovaría su caducidad
    // sin que nadie haya escrito nada.
    if (serverDraftRef.current?.draftId && lastSyncedRef.current === null) {
      lastSyncedRef.current = snapshot({
        visitDate: initialDate,
        ...initialTexts(initialValues),
      });
    }
  }, [initialValues]);

  // Solo se mira una vez, al montar — no en cada cambio de storageKey, que
  // no debería cambiar durante la vida de un mismo formulario abierto.
  useEffect(() => {
    purgeStaleDrafts(DRAFT_TTL_MS);
    if (!storageKey) return;
    const draft = readDraft<Partial<FormValues>>(storageKey, DRAFT_TTL_MS);
    if (!draft) return;
    if (Date.now() - draft.savedAt < AUTO_APPLY_THRESHOLD_MS) {
      applyDraft(draft);
      setAutoAppliedDraft(draft);
    } else {
      pendingDraftRef.current = true;
      setPendingDraft(draft);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!storageKey) return;
    // Primero la copia local (síncrona, no puede fallar por red ni por sesión)
    // y después, si hay borrador en el servidor, su sincronización.
    const tick = () => {
      saveDraftNow();
      void syncToServer();
    };
    const interval = setInterval(tick, AUTOSAVE_INTERVAL_MS);
    // Además del intervalo, un volcado inmediato al ocultarse la pestaña o
    // irse de la página (cambiar de app, cerrarla, recargar) y al desmontarse
    // el formulario (navegar por la barra lateral, cerrar el diálogo de
    // edición): los casos más probables de perder lo escrito desde el último
    // autoguardado periódico.
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") tick();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", saveDraftNow);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", saveDraftNow);
      tick();
    };
  }, [storageKey, saveDraftNow, syncToServer]);

  // En vez de <form action={formAction}>: ese prop hace que React vacíe el
  // formulario al terminar, aunque el guardado falle (ver el comentario sobre
  // los campos controlados). Se guarda un borrador justo antes de enviar —
  // si el envío muere por la sesión, la red o el servidor, ya está a salvo.
  async function submitData(data: FormData) {
    if (pending || submittingRef.current) return;
    submittingRef.current = true;
    try {
      saveDraftNow();
      // Si el autoguardado está creando el borrador justo ahora, hay que
      // esperar a que termine para firmar ESE borrador y no crear una consulta
      // aparte dejando el borrador huérfano en la ficha.
      if (syncRef.current) await syncRef.current;
      startTransition(() => formAction(data));
    } finally {
      submittingRef.current = false;
    }
  }

  // Con firma, enviar abre antes el resumen (SignConsultationDialog) y se
  // envía al confirmar.
  const [signData, setSignData] = useState<FormData | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submittingRef.current) return;
    // Antes de esperar nada: currentTarget deja de existir tras un await.
    const data = new FormData(event.currentTarget);
    if (signing) {
      if (!canSign) return;
      setSignData(data);
      return;
    }
    void submitData(data);
  }

  // Firma solo el responsable elegido, con su propia cuenta.
  const responsibleName =
    responsible?.options.find((o) => o.id === practitionerId)?.label ?? null;
  const canSign =
    !signing ||
    (practitionerId !== "" && practitionerId === signing.currentUserId);
  const signerNoteId = `${formId}-signer`;
  const signerNote = !signing
    ? null
    : !practitionerId
      ? "Elige el profesional responsable: es quien firma la consulta."
      : !canSign
        ? `La firma ${responsibleName ?? "su profesional responsable"} con su propia cuenta. Guarda el borrador y avísale.`
        : null;

  const loginHref = `/session/expired?reason=SESSION_EXPIRED&redirect=${encodeURIComponent(pathname)}`;

  // Los de la plantilla, más cualquier otro que la consulta ya traiga con
  // datos (ver visibleFields) — calculado sobre los valores iniciales, no
  // los actuales, para que un campo no desaparezca al vaciarlo mientras se
  // escribe.
  const fields = visibleFields(template, initialValues, enabledFields);

  // Fecha y responsable, plegados en una línea con «Cambiar fecha o
  // profesional»: casi siempre valen como vienen (ahora y el profesional de
  // la cita) y empujaban lo clínico fuera de la pantalla. Si falta el
  // responsable se enseñan abiertos para elegirlo. (La fecha solo falta un
  // instante al montar: se rellena con la hora actual en un efecto.)
  const visitDetailsMissing = !!responsible && !practitionerId;
  const showVisitDetails = visitDetailsOpen || visitDetailsMissing;
  const visitDetailsId = `${formId}-visit-details`;

  // Junto a los botones (también en el pie fijo del panel), para que se vea
  // sin subir: cuándo quedó guardado el borrador o por qué no se pudo guardar.
  const draftText = serverSavedAt
    ? `Borrador guardado a las ${formatInClinicTimeZone(serverSavedAt, {
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : "Se guarda solo, como borrador, mientras escribes";
  const draftStatus = serverDraft && (
    <p
      aria-live="polite"
      data-testid="draft-status"
      className={`text-sm ${syncError ? "text-destructive" : "text-muted-foreground"}`}
    >
      {syncError ?? draftText}
    </p>
  );

  const actionsBar = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Button
        type="submit"
        form={formId}
        disabled={pending || !canSign}
        aria-describedby={signerNote ? signerNoteId : undefined}
        className="w-fit"
      >
        {pending
          ? signing
            ? "Firmando..."
            : "Guardando..."
          : signing
            ? "Finalizar y firmar"
            : submitLabel}
      </Button>
      {serverDraft && (
        <Button
          type="button"
          variant="outline"
          disabled={pending || savingDraft || leaving}
          onClick={
            exitHref
              ? () => void saveAndLeave()
              : () => {
                  saveDraftNow();
                  void syncToServer();
                }
          }
        >
          {savingDraft || leaving
            ? "Guardando borrador..."
            : exitHref
              ? "Guardar y salir"
              : "Guardar borrador"}
        </Button>
      )}
      {onCancel ? (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          Cancelar
        </Button>
      ) : (
        cancelHref && (
          <Button
            type="button"
            variant="ghost"
            disabled={pending || leaving}
            onClick={handleCancelClick}
            className="text-destructive hover:text-destructive"
          >
            Descartar consulta
          </Button>
        )
      )}
      {draftStatus}
      {signerNote && (
        <p id={signerNoteId} className="w-full text-sm text-muted-foreground">
          {signerNote}
        </p>
      )}
    </div>
  );

  return (
    <form id={formId} onSubmit={handleSubmit} className="grid gap-4">
      {autoAppliedDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm">
          <span>
            Se recuperó tu borrador autoguardado de las{" "}
            {formatDraftTime(autoAppliedDraft.savedAt)} — puedes seguir
            editándolo.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={discardAutoApplied}
          >
            Descartar y empezar de nuevo
          </Button>
        </div>
      )}
      {pendingDraft && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-input bg-muted/50 px-3 py-2 text-sm">
          <span>
            Hay un borrador autoguardado de las{" "}
            {formatDraftTime(pendingDraft.savedAt)}.
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={discardPendingDraft}
            >
              Descartar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={acceptPendingDraft}
            >
              Restaurar
            </Button>
          </div>
        </div>
      )}
      {draftFailed && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          No se puede guardar una copia automática en este dispositivo
          (almacenamiento lleno o bloqueado). Guarda la consulta cuanto antes o
          copia el texto antes de salir de esta página.
        </p>
      )}
      {!visitDetailsMissing && values.visitDate && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <p>
            Consulta del {readableVisitDate(values.visitDate)}
            {responsible && responsibleName
              ? ` · Responsable: ${responsibleName}`
              : ""}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={visitDetailsOpen}
            aria-controls={visitDetailsId}
            onClick={() => setVisitDetailsOpen((open) => !open)}
          >
            Cambiar fecha o profesional
          </Button>
          {/* También junto a los botones, que quedan al final: ahí es donde se
              anuncia a los lectores de pantalla. */}
          {serverDraft && !syncError && (
            <span aria-hidden className="text-muted-foreground sm:ml-auto">
              {draftText}
            </span>
          )}
        </div>
      )}
      {/* Plegados siguen en el formulario: se envían igual. */}
      <div id={visitDetailsId} hidden={!showVisitDetails}>
        <div className="grid gap-4">
          <div className="space-y-2">
            <Label htmlFor="visitDate">Fecha de la consulta</Label>
            <Input
              id="visitDate"
              name="visitDate"
              type="datetime-local"
              value={values.visitDate}
              onChange={(e) => setField("visitDate", e.target.value)}
              disabled={pending}
            />
            <p className="text-xs text-muted-foreground">
              Se rellena con la fecha y hora actuales — edítala si la consulta
              fue en otro momento.
            </p>
          </div>
          {responsible && (
            <div className="space-y-2">
              <Label htmlFor="practitionerId">Profesional responsable</Label>
              <NativeSelect
                id="practitionerId"
                name="practitionerId"
                required
                value={practitionerId}
                onChange={(e) => {
                  setPractitionerId(e.target.value);
                  practitionerIdRef.current = e.target.value;
                  // Que el borrador del servidor recoja el cambio aunque no se
                  // haya tocado ningún texto.
                  lastSyncedRef.current = null;
                  void syncToServer();
                }}
                disabled={pending || !!responsible.lockedHint}
                aria-describedby="practitionerId-hint"
              >
                <option value="">Elige un profesional…</option>
                {responsible.options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
              <p
                id="practitionerId-hint"
                className="text-xs text-muted-foreground"
              >
                {responsibleHint(responsible, practitionerId)}
              </p>
            </div>
          )}
        </div>
      </div>
      {fields.map((field) => {
        const label = fieldLabel(template, field);
        const kind = FIELD_KIND[field];
        // El cursor empieza en el primer campo (normalmente «Motivo»): al
        // abrir la consulta se quedaba en la barra lateral.
        const autoFocus = field === fields[0];
        if (kind === "rich") {
          const labelId = `${formId}-${field}-label`;
          return (
            <div key={field} className="space-y-2">
              <Label id={labelId}>{label}</Label>
              <input type="hidden" name={field} value={values[field]} />
              <RichTextEditor
                value={values[field]}
                onChange={(html) => setField(field, html)}
                disabled={pending}
                labelledBy={labelId}
                autoFocus={autoFocus}
              />
            </div>
          );
        }
        if (kind === "textarea") {
          return (
            <div key={field} className="space-y-2">
              <Label htmlFor={field}>{label}</Label>
              <Textarea
                id={field}
                name={field}
                value={values[field]}
                onChange={(e) => setField(field, e.target.value)}
                disabled={pending}
                rows={2}
                autoFocus={autoFocus}
              />
            </div>
          );
        }
        return (
          <div key={field} className="space-y-2">
            <Label htmlFor={field}>{label}</Label>
            <Input
              id={field}
              name={field}
              value={values[field]}
              onChange={(e) => setField(field, e.target.value)}
              disabled={pending}
              autoFocus={autoFocus}
              maxLength={200}
              autoComplete="off"
              list={
                field === "referringDoctor" &&
                referringDoctorSuggestions.length > 0
                  ? "referringDoctor-options"
                  : undefined
              }
            />
            {field === "referringDoctor" &&
              referringDoctorSuggestions.length > 0 && (
                <datalist id="referringDoctor-options">
                  {referringDoctorSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              )}
          </div>
        );
      })}
      {state.sessionExpired ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm">
          <span className="text-destructive">
            {state.error}{" "}
            {draftFailed
              ? "No se ha podido guardar una copia en este dispositivo: copia el texto antes de salir."
              : "Lo que has escrito está guardado como borrador en este dispositivo."}
          </span>
          <Button type="button" size="sm" asChild>
            <a href={loginHref}>Iniciar sesión y seguir editando</a>
          </Button>
        </div>
      ) : (
        state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )
      )}
      {attachmentsPatientId && (serverDraft || initialValues?.id) && (
        <AttachmentsPanel
          patientId={attachmentsPatientId}
          entryId={
            serverDraft
              ? (serverDraft.draftId ?? null)
              : (initialValues?.id ?? null)
          }
          ensureEntryId={serverDraft ? ensureDraftId : undefined}
          canManage
        />
      )}
      {actionsContainer === undefined
        ? actionsBar
        : actionsContainer && createPortal(actionsBar, actionsContainer)}
      {signing && (
        <SignConsultationDialog
          open={signData !== null}
          onOpenChange={(open) => {
            if (!open) setSignData(null);
          }}
          visitDate={readableVisitDate(values.visitDate)}
          responsible={responsibleName ?? "Su profesional responsable"}
          items={signSummary(template, fields, values)}
          allergies={patientAllergies}
          patientId={attachmentsPatientId}
          fromAppointment={!!initialValues?.appointmentId}
          pending={pending}
          onConfirm={() => {
            const data = signData;
            setSignData(null);
            if (data) void submitData(data);
          }}
        />
      )}
      {cancelHref && !onCancel && (
        <CancelConsultaDialog
          open={cancelOpen}
          onOpenChange={setCancelOpen}
          discarding={discarding}
          error={cancelError}
          onConfirm={discardAndLeave}
        />
      )}
    </form>
  );
}
