"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDownIcon,
  ChevronUpDownIcon,
  ChevronUpIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import { PatientInsurance } from "@/components/patients/patient-insurance";
import { PatientRowActions } from "@/components/patients/patient-row-actions";
import { formatInClinicTimeZone } from "@/lib/clinic-time";
import { formatPhone } from "@/lib/phone";
import { bulkDeletePatientsAction } from "@/lib/actions/patients";
import type { InsuranceOption } from "@/lib/insurance";
import type { Patient } from "@/lib/types";
import {
  cn,
  formatDateShort,
  formatDocumentId,
  formatLegacyId,
} from "@/lib/utils";

type PatientSortBy = "name" | "dateOfBirth";
type SortDirection = "asc" | "desc";

interface PatientsTableProps {
  patients: Patient[];
  showOrigin: boolean;
  // El título de la columna de la próxima cita («Próxima cita contigo» para
  // cada profesional, que solo ve las suyas). Sin él, no hay columna: quien no
  // tiene acceso a la Agenda no la ve.
  nextAppointmentLabel?: string;
  emptyMessage: string;
  // recepcion can't archive (see the comment where this table is called) —
  // hides both the bulk "Dar de baja" path and the row menu's "Archivar",
  // since the checkboxes/selection UI exists only to feed that action.
  canArchive: boolean;
  insuranceOptions?: InsuranceOption[];
  // Current sort + search, mirrored from the URL by the page above — used
  // only to build each sortable header's href and pick its chevron icon,
  // never to re-sort `patients` client-side (the server already returned
  // them in the requested order).
  search?: string;
  sortBy?: PatientSortBy;
  sortDir?: SortDirection;
}

// Nombre/Fecha de nacimiento headers: chevron-up-down when this column
// isn't the active sort, chevron-up/down once it is — clicking always goes
// to page 1 (a different order can't assume the same page still makes
// sense) and flips direction if this column is already active, otherwise
// starts ascending.
function SortableHeader({
  label,
  column,
  search,
  sortBy,
  sortDir,
}: {
  label: string;
  column: PatientSortBy;
  search?: string;
  sortBy?: PatientSortBy;
  sortDir: SortDirection;
}) {
  const active = sortBy === column;
  const nextDir: SortDirection = active && sortDir === "asc" ? "desc" : "asc";
  const Icon = !active
    ? ChevronUpDownIcon
    : sortDir === "asc"
      ? ChevronUpIcon
      : ChevronDownIcon;

  const href = new URLSearchParams();
  if (search) href.set("search", search);
  href.set("sortBy", column);
  href.set("sortDir", nextDir);

  return (
    <Link
      href={`/patients?${href.toString()}`}
      className="inline-flex items-center gap-1 hover:text-foreground"
    >
      {label}
      <Icon className="size-4" />
    </Link>
  );
}

function nextAppointmentText(patient: Patient): string {
  return patient.nextAppointment
    ? formatInClinicTimeZone(patient.nextAppointment.scheduledAt, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Sin cita";
}

// Selection lives entirely in this Client Component's own state — the page
// around it stays a Server Component. Give this a `key` tied to whatever
// changes the visible rows (page number, search term) from the parent, so
// navigating resets the selection instead of leaving stale ids selected
// against a different set of rows.
export function PatientsTable({
  patients,
  showOrigin,
  nextAppointmentLabel,
  emptyMessage,
  canArchive,
  insuranceOptions,
  search,
  sortBy,
  sortDir = "asc",
}: PatientsTableProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    deleted: number;
    skipped: number;
  } | null>(null);

  // También las desactivadas: el paciente la sigue teniendo.
  const insuranceName = (patient: Patient) =>
    insuranceOptions?.find((o) => o.id === patient.insuranceEntityId)?.label;
  // La aseguradora tiene su columna en pantallas anchas; en las demás no cabe
  // y va debajo del nombre, como el teléfono y la próxima cita en el móvil.
  const showInsurance = insuranceOptions !== undefined;

  const allSelected =
    patients.length > 0 && patients.every((p) => selected.has(p.id));
  const someSelected = selected.size > 0 && !allSelected;

  // Toda la fila abre la ficha con el ratón; con el teclado, el nombre es un
  // enlace. No cuenta un clic en lo que ya hace otra cosa, ni los de los
  // diálogos de la fila (React los sube hasta aquí aunque se pinten fuera), ni
  // soltar el ratón tras seleccionar un teléfono para copiarlo.
  function openFromRow(
    event: React.MouseEvent<HTMLTableRowElement>,
    href: string,
  ) {
    const target = event.target as Element;
    if (
      !event.currentTarget.contains(target) ||
      target.closest("a, button, input, label, [data-row-ignore]") ||
      window.getSelection()?.toString()
    )
      return;
    if (event.metaKey || event.ctrlKey) window.open(href, "_blank", "noopener");
    else router.push(href);
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(patients.map((p) => p.id)));
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function confirmBulkDelete() {
    setError(null);
    startTransition(async () => {
      const ids = Array.from(selected);
      const state = await bulkDeletePatientsAction(ids);
      if (state.error) {
        setError(state.error);
        return;
      }
      if (state.result) {
        setResult({
          deleted: state.result.deleted,
          skipped: state.result.skipped.length,
        });
        setSelected(new Set());
        setConfirmOpen(false);
      }
    });
  }

  const selectedCount = selected.size;

  return (
    <div className="space-y-3">
      {canArchive && selectedCount > 0 && (
        <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span>
            {selectedCount} paciente{selectedCount === 1 ? "" : "s"}{" "}
            seleccionado{selectedCount === 1 ? "" : "s"}
          </span>
          <Dialog
            open={confirmOpen}
            onOpenChange={(next) => {
              setConfirmOpen(next);
              if (!next) setError(null);
            }}
          >
            <DialogTrigger asChild>
              <Button variant="destructive" size="sm">
                Dar de baja
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  ¿Dar de baja a {selectedCount} paciente
                  {selectedCount === 1 ? "" : "s"}?
                </DialogTitle>
                <DialogDescription>
                  Dejarán de aparecer en listados y búsquedas, pero su historial
                  no se elimina.
                </DialogDescription>
              </DialogHeader>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setConfirmOpen(false)}
                  disabled={pending}
                >
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  disabled={pending}
                  onClick={confirmBulkDelete}
                >
                  {pending ? "Dando de baja..." : "Confirmar baja"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {result && (
        <p className="text-sm text-muted-foreground">
          {result.deleted} paciente{result.deleted === 1 ? "" : "s"} dado
          {result.deleted === 1 ? "" : "s"} de baja.
          {result.skipped > 0 &&
            ` ${result.skipped} no se ${result.skipped === 1 ? "pudo" : "pudieron"} dar de baja.`}
        </p>
      )}

      <div className="rounded-md border bg-background">
        {/* De 1280 a 1536 px, con todas las columnas, las celdas van algo más
            juntas: si no, «Acciones» quedaba fuera de la vista. */}
        <Table className="xl:max-2xl:[&_td]:px-2 xl:max-2xl:[&_th]:px-2">
          <TableHeader>
            <TableRow>
              {canArchive && (
                <TableHead className="hidden w-10 md:table-cell">
                  <Checkbox
                    checked={
                      allSelected
                        ? true
                        : someSelected
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={toggleAll}
                    disabled={patients.length === 0}
                    aria-label="Seleccionar todos los pacientes de esta página"
                  />
                </TableHead>
              )}
              <TableHead>
                <SortableHeader
                  label="Nombre"
                  column="name"
                  search={search}
                  sortBy={sortBy}
                  sortDir={sortDir}
                />
              </TableHead>
              {showInsurance && (
                <TableHead className="hidden xl:table-cell">
                  Aseguradora
                </TableHead>
              )}
              {nextAppointmentLabel && (
                <TableHead className="hidden md:table-cell">
                  {nextAppointmentLabel}
                </TableHead>
              )}
              <TableHead className="hidden md:table-cell">Teléfono</TableHead>
              <TableHead className="hidden lg:table-cell">Documento</TableHead>
              <TableHead className="hidden lg:table-cell">
                <SortableHeader
                  label="Nacimiento"
                  column="dateOfBirth"
                  search={search}
                  sortBy={sortBy}
                  sortDir={sortDir}
                />
              </TableHead>
              {showOrigin && (
                <TableHead className="hidden xl:table-cell">
                  Origen del alta
                </TableHead>
              )}
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {patients.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="text-center whitespace-normal text-muted-foreground"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
            {patients.map((patient) => (
              <TableRow
                key={patient.id}
                data-state={selected.has(patient.id) ? "selected" : undefined}
                onClick={(event) =>
                  openFromRow(event, `/patients/${patient.id}`)
                }
                className="cursor-pointer"
              >
                {canArchive && (
                  <TableCell
                    data-row-ignore
                    className="hidden cursor-default md:table-cell"
                  >
                    <Checkbox
                      checked={selected.has(patient.id)}
                      onCheckedChange={() => toggleOne(patient.id)}
                      aria-label={`Seleccionar ${patient.firstName} ${patient.lastName}`}
                    />
                  </TableCell>
                )}
                <TableCell className="whitespace-normal md:whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <InitialsAvatar
                      firstName={patient.firstName}
                      lastName={patient.lastName}
                      size="sm"
                    />
                    <div className="min-w-0 space-y-1">
                      <Link
                        href={`/patients/${patient.id}`}
                        className="font-semibold hover:underline"
                      >
                        {patient.firstName} {patient.lastName}
                      </Link>
                      {/* Relaciona al paciente con sus papeles y con el
                          programa anterior. */}
                      {patient.legacyId && (
                        <p className="text-detail text-muted-foreground">
                          Nº de historia {formatLegacyId(patient.legacyId)}
                        </p>
                      )}
                      {/* Sin sitio para su columna, debajo del nombre. */}
                      {insuranceName(patient) && (
                        <div className="max-w-64 whitespace-normal xl:hidden">
                          <PatientInsurance
                            patient={{ insuranceName: insuranceName(patient) }}
                          />
                        </div>
                      )}
                      {/* En el móvil no caben las columnas: lo que se busca al
                          mirar la lista va debajo del nombre. */}
                      <div className="text-detail text-muted-foreground md:hidden">
                        {patient.phone && <p>{formatPhone(patient.phone)}</p>}
                        {nextAppointmentLabel && patient.nextAppointment && (
                          <p className="font-medium text-foreground">
                            {nextAppointmentLabel}:{" "}
                            {nextAppointmentText(patient)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </TableCell>
                {showInsurance && (
                  // Los nombres largos parten en dos líneas en vez de ensanchar
                  // la tabla o de bajar palabra a palabra; entero, al pasar el
                  // ratón y en la ficha.
                  <TableCell className="hidden whitespace-normal xl:table-cell">
                    {insuranceName(patient) ? (
                      <span
                        title={insuranceName(patient)}
                        className="line-clamp-2 max-w-56 min-w-32"
                      >
                        {insuranceName(patient)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                )}
                {nextAppointmentLabel && (
                  <TableCell
                    className={cn(
                      "hidden md:table-cell",
                      !patient.nextAppointment && "text-muted-foreground",
                    )}
                  >
                    {nextAppointmentText(patient)}
                  </TableCell>
                )}
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {patient.phone ? formatPhone(patient.phone) : "-"}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatDocumentId(patient.documentId)}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatDateShort(patient.dateOfBirth)}
                </TableCell>
                {showOrigin && (
                  <TableCell className="hidden text-muted-foreground xl:table-cell">
                    {
                      {
                        manual: "Manual",
                        import: "Importación",
                        whatsapp: "WhatsApp",
                        unknown: "Desconocido",
                      }[patient.creationSource ?? "unknown"]
                    }
                  </TableCell>
                )}
                <TableCell data-row-ignore className="cursor-default">
                  <PatientRowActions
                    patient={patient}
                    canArchive={canArchive}
                    insuranceOptions={insuranceOptions}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
