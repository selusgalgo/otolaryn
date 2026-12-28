"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { AttachmentsPanel } from "@/components/clinical-entries/attachments-panel";
import { ClinicalEntryAddenda } from "@/components/clinical-entries/clinical-entry-addenda";
import { responsibleLabel, writtenByLabel } from "@/lib/consultation-people";
import { signatureLabel } from "@/lib/consultation-signature";
import { RestrictedConsulta } from "@/components/clinical-entries/restricted-consulta";
import { recordConsultaOpenedAction } from "@/lib/actions/clinical-entries";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import {
  FIELD_KIND,
  fieldLabel,
  visibleFields,
  type ConsultationField,
  type ConsultationTemplate,
} from "@/lib/consultation-template";
import { PatientClinicalHeader } from "@/components/patients/patient-clinical-header";
import type { PatientClinicalSummary } from "@/lib/patient-clinical-summary";
import type { ClinicalEntry } from "@/lib/types";

// Panel flotante a la derecha de la ficha (sobre ella, con el fondo
// oscurecido) para ver una consulta sin salir de la ficha (a petición de los médicos: les resulta más natural que una página
// por consulta). La consulta abierta vive en la URL (?consulta=<id>) para que
// recargar, el botón atrás y compartir el enlace sigan funcionando; se cambia
// con history.pushState, que Next integra con useSearchParams sin volver a
// pedir la página al servidor. Los datos salen del listado que la ficha ya
// trae (todos los campos, doctor y nº de adjuntos), así que abrir es inmediato.
// Solo consultas cerradas (firmadas o anteriores a la firma): los borradores
// siguen en su página, con su autoguardado contra el servidor. Una consulta
// cerrada no se edita ni se elimina (fase 2): los cambios van en adendas. La página de la consulta se mantiene para
// enlaces directos e impresión.

export const CONSULTA_PARAM = "consulta";

// Campos con su propio PDF imprimible (rutas hermanas de la página de la consulta).
const PRINTABLE: Partial<Record<ConsultationField, string>> = {
  treatment: "treatment-pdf",
  report: "report-pdf",
};

interface ConsultaPanelContextValue {
  openId: string | null;
  open: (entryId: string) => void;
}

const ConsultaPanelContext = createContext<ConsultaPanelContextValue | null>(
  null,
);

function urlWithConsulta(entryId: string | null): string {
  const url = new URL(window.location.href);
  if (entryId) url.searchParams.set(CONSULTA_PARAM, entryId);
  else url.searchParams.delete(CONSULTA_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

function formatDateTime(iso: string): string {
  return formatInClinicTimeZone(iso, {
    dateStyle: "long",
    timeStyle: "short",
  });
}

interface ConsultaWorkspaceProps {
  patientId: string;
  // Consultas de la página actual del listado, en su orden (más reciente
  // primero). Los borradores se ignoran: no se abren en el panel.
  entries: ClinicalEntry[];
  template: ConsultationTemplate;
  enabledFields: ConsultationField[];
  // Recepción no: ve la fecha, el médico y lo que puede imprimir.
  canViewContent: boolean;
  // Profesionales y administradores: añadir adendas y archivos.
  canAddAddenda: boolean;
  // Alergias, medicación y antecedentes, fijos bajo el título del panel (null
  // para Recepción, que no ve contenido clínico).
  clinicalSummary?: PatientClinicalSummary | null;
  // La ficha completa: queda detrás del panel, oscurecida.
  children: ReactNode;
}

export function ConsultaWorkspace({
  patientId,
  entries,
  template,
  enabledFields,
  canViewContent,
  canAddAddenda,
  clinicalSummary,
  children,
}: ConsultaWorkspaceProps) {
  const searchParams = useSearchParams();
  const openId = searchParams.get(CONSULTA_PARAM);

  const navigate = useCallback((entryId: string | null) => {
    window.history.pushState(null, "", urlWithConsulta(entryId));
  }, []);

  const open = useCallback((entryId: string) => navigate(entryId), [navigate]);
  const close = useCallback(() => navigate(null), [navigate]);

  // Mientras el panel está abierto la ficha de detrás no se desplaza: la
  // rueda y el scroll táctil se quedan en el panel.
  const isOpen = openId !== null;
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  // Al cerrar, el foco vuelve a la fila de la última consulta vista; si no, se
  // perdía y con el teclado había que empezar desde arriba.
  const lastOpenRef = useRef<string | null>(null);
  useEffect(() => {
    const last = lastOpenRef.current;
    if (!openId && last)
      [...document.querySelectorAll<HTMLElement>("[data-consulta-link]")]
        .find((link) => link.dataset.consultaLink === last)
        ?.focus();
    lastOpenRef.current = openId;
  }, [openId]);

  const signed = entries.filter((e) => e.status !== "borrador");
  const index = openId ? signed.findIndex((e) => e.id === openId) : -1;
  const entry = index >= 0 ? signed[index] : null;

  return (
    <ConsultaPanelContext.Provider value={{ openId, open }}>
      {/* inert: con el panel abierto la ficha de detrás no recibe foco ni
          clics (el tabulador se queda en el panel). */}
      <div inert={isOpen}>{children}</div>
      {isOpen && (
        <>
          {/* Panel flotante a la derecha sobre la ficha oscurecida; un clic
              en el fondo lo cierra. */}
          <div
            className="fixed inset-0 z-40 bg-black/50 duration-200 animate-in fade-in-0"
            aria-hidden
            onClick={close}
          />
          <aside
            aria-label="Consulta"
            className="fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-background shadow-2xl duration-300 animate-in slide-in-from-right sm:max-w-2xl lg:max-w-3xl"
          >
            {entry ? (
              <ConsultaPanelBody
                // Remontar al cambiar de consulta: vuelve arriba del todo.
                key={entry.id}
                patientId={patientId}
                entry={entry}
                template={template}
                enabledFields={enabledFields}
                canViewContent={canViewContent}
                canAddAddenda={canAddAddenda}
                clinicalSummary={clinicalSummary ?? null}
                newer={index > 0 ? signed[index - 1] : null}
                older={index < signed.length - 1 ? signed[index + 1] : null}
                onNavigate={open}
                onClose={close}
              />
            ) : (
              <MissingEntry
                patientId={patientId}
                entryId={openId}
                onClose={close}
              />
            )}
          </aside>
        </>
      )}
    </ConsultaPanelContext.Provider>
  );
}

// Enlace de la tabla de Consultas: un clic normal abre el panel; Ctrl/Cmd+clic,
// clic central o "abrir en pestaña nueva" siguen yendo a la página de la
// consulta, como antes.
export function OpenConsultaLink({
  patientId,
  entryId,
  className,
  children,
  ...rest
}: Omit<ComponentProps<"a">, "href" | "onClick" | "ref"> & {
  patientId: string;
  entryId: string;
  children: ReactNode;
}) {
  const ctx = useContext(ConsultaPanelContext);
  const isCurrent = ctx?.openId === entryId;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      !ctx ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    if (!isCurrent) ctx.open(entryId);
  }

  return (
    <Link
      {...rest}
      href={`/patients/${patientId}/clinical-entries/${entryId}`}
      onClick={handleClick}
      aria-current={isCurrent ? "true" : undefined}
      data-consulta-link={entryId}
      className={className}
    >
      {children}
    </Link>
  );
}

function MissingEntry({
  patientId,
  entryId,
  onClose,
}: {
  patientId: string;
  entryId: string | null;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Consulta</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Cerrar"
          onClick={onClose}
        >
          <XMarkIcon />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Esta consulta no está en la página actual del listado.
      </p>
      {entryId && (
        <Button asChild variant="outline" className="w-fit">
          <Link href={`/patients/${patientId}/clinical-entries/${entryId}`}>
            Abrir la consulta
          </Link>
        </Button>
      )}
    </div>
  );
}

function ConsultaPanelBody({
  patientId,
  entry,
  template,
  enabledFields,
  canViewContent,
  canAddAddenda,
  clinicalSummary,
  newer,
  older,
  onNavigate,
  onClose,
}: {
  patientId: string;
  entry: ClinicalEntry;
  template: ConsultationTemplate;
  enabledFields: ConsultationField[];
  canViewContent: boolean;
  canAddAddenda: boolean;
  clinicalSummary: PatientClinicalSummary | null;
  newer: ClinicalEntry | null;
  older: ClinicalEntry | null;
  onNavigate: (entryId: string) => void;
  onClose: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Foco al título al abrir o cambiar de consulta, para lectores de pantalla y
  // para que Escape funcione sin tener que hacer clic dentro.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // Que abrirla quede en el registro de accesos (el cuerpo se remonta con
  // cada consulta, así que se apunta una vez por consulta abierta).
  useEffect(() => {
    void recordConsultaOpenedAction(entry.id);
  }, [entry.id]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector("[role=dialog]")
      ) {
        onClose();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const fields = visibleFields(template, entry, enabledFields);

  const doctor = responsibleLabel(entry);
  const writtenBy = writtenByLabel(entry);
  const signature = signatureLabel(entry);
  const pageHref = `/patients/${patientId}/clinical-entries/${entry.id}`;

  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b px-5 py-4">
        <div className="min-w-0">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-lg leading-tight font-semibold outline-none"
          >
            {formatDateTime(entry.visitDate)}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {doctor ? (
              <span className="font-medium text-foreground">{doctor}</span>
            ) : (
              "Profesional no indicado"
            )}
          </p>
          {writtenBy && (
            <p className="text-xs text-muted-foreground">{writtenBy}</p>
          )}
          {signature && (
            <p
              className="text-xs text-muted-foreground"
              data-testid="consulta-signature"
            >
              {signature}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Consulta más reciente"
            title="Consulta más reciente"
            disabled={!newer}
            onClick={() => newer && onNavigate(newer.id)}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Consulta anterior"
            title="Consulta anterior"
            disabled={!older}
            onClick={() => older && onNavigate(older.id)}
          >
            <ChevronRightIcon />
          </Button>
          <Button
            asChild
            variant="ghost"
            size="icon-sm"
            aria-label="Abrir en página completa"
            title="Abrir en página completa"
          >
            <Link href={pageHref}>
              <ArrowTopRightOnSquareIcon />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Cerrar"
            title="Cerrar"
            onClick={onClose}
          >
            <XMarkIcon />
          </Button>
        </div>
      </header>

      {/* Fuera de la zona que se desplaza: queda a la vista al leer la
          consulta. */}
      {clinicalSummary && (
        <PatientClinicalHeader
          summary={clinicalSummary}
          className="rounded-none border-0 border-b px-5 shadow-none"
        />
      )}

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {!canViewContent ? (
          <RestrictedConsulta entry={entry} pageHref={pageHref} />
        ) : (
          <div className="space-y-5">
            {/* Mismos campos que la página de la consulta: los de la plantilla
                de la clínica, en su orden; el primero sale siempre y el resto
                solo si tiene texto. */}
            {fields
              .filter((field) => field === "chiefComplaint" || !!entry[field])
              .map((field) => {
                const printHref = PRINTABLE[field];
                return (
                  <section key={field} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">
                        {fieldLabel(template, field)}
                      </h3>
                      {printHref && (
                        <Button asChild size="sm" variant="ghost">
                          <a
                            href={`${pageHref}/${printHref}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ArrowDownTrayIcon data-icon="inline-start" />
                            Imprimir
                          </a>
                        </Button>
                      )}
                    </div>
                    {FIELD_KIND[field] === "rich" ? (
                      <RichTextContent html={entry[field] ?? ""} />
                    ) : (
                      <p className="text-sm whitespace-pre-wrap">
                        {entry[field]}
                      </p>
                    )}
                  </section>
                );
              })}
            {/* Una consulta cerrada admite archivos nuevos (un resultado que
                llega después), pero no pierde ninguno. */}
            <AttachmentsPanel
              patientId={patientId}
              entryId={entry.id}
              canManage={canAddAddenda}
              canRemove={false}
            />
            <ClinicalEntryAddenda
              patientId={patientId}
              entryId={entry.id}
              canAdd={canAddAddenda}
            />
          </div>
        )}
      </div>
    </>
  );
}
