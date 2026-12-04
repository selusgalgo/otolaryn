"use client";

import { useRef, useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AppointmentForm } from "@/components/appointments/appointment-form";
import { PatientPicker } from "@/components/appointments/patient-picker";
import { createAppointmentFromAgendaAction } from "@/lib/actions/appointments";
import type { PractitionerOption } from "@/lib/practitioners";
import { cn } from "@/lib/utils";
import { confirmDiscardUnsavedChanges } from "@/lib/unsaved-changes";

// Agenda's "Nueva cita" button: a modal instead of a full navigation to
// /appointments/new, since staying on the Agenda list — which just
// revalidates in place once the cita is created — is a smaller jump than
// leaving the screen entirely. /appointments/new itself stays as a real
// page reachable directly by URL, but both Agenda's "Nueva cita" and
// Escritorio's "Crear" (which arrives with a day already picked from its
// calendar, via defaultDate) now go through this dialog instead.
export function NewAppointmentDialog({
  practitioners,
  defaultDate,
  defaultTime,
  defaultDurationMinutes,
  defaultPractitionerId,
  listDayFreeSlots,
  triggerLabel = "Nueva cita",
  onCreated,
  open: openProp,
  onOpenChange: onOpenChangeProp,
  hideTrigger = false,
}: {
  practitioners?: PractitionerOption[] | null;
  // Pre-fills the date field — Escritorio passes the day selected on its
  // mini-calendar, Agenda the active day; a "Nueva cita" button without a day
  // leaves this unset and lets the user pick.
  defaultDate?: string;
  // With a day *and* an hour (a slot clicked in Agenda's "Horas libres")
  // there is nothing left to decide but the patient: the dialog shows those
  // as a summary instead of fields, and no slot suggestions.
  defaultTime?: string;
  // The Duración the clicked slot was computed for.
  defaultDurationMinutes?: number;
  // Pre-selects the Profesional field — Agenda passes whichever profesional
  // its own filter is scoped to.
  defaultPractitionerId?: string;
  // Agenda's header button: the day is chosen but not the hour, so the free-slots
  // block lists that whole day instead of the next 5 slots. See
  // AppointmentForm's listDayFreeSlots.
  listDayFreeSlots?: boolean;
  triggerLabel?: string;
  // Called after a successful create, in addition to closing the dialog —
  // Escritorio's calendar uses this to re-fetch the visible month so the
  // "Programado para" list picks up the new cita without a page reload
  // (the server-side revalidatePath alone doesn't reach into a client
  // component's own state).
  onCreated?: () => void;
  // Controlled open state — Agenda opens this dialog itself (clicking a free
  // hour), so it needs to drive `open` from outside instead of this
  // component's own trigger button. Uncontrolled (internal state) by default.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Skips rendering the built-in trigger button — pairs with controlled
  // `open` above, since a dialog opened programmatically has no button of
  // its own to click.
  hideTrigger?: boolean;
}) {
  const [openState, setOpenState] = useState(false);
  const dirtyRef = useRef(false);
  const open = openProp ?? openState;
  const updateOpen = onOpenChangeProp ?? setOpenState;
  const slotChosen = Boolean(defaultDate && defaultTime);

  function setOpen(next: boolean) {
    if (!next && !confirmDiscardUnsavedChanges(dirtyRef.current)) return;
    if (!next) dirtyRef.current = false;
    updateOpen(next);
  }

  function closeAfterSave() {
    dirtyRef.current = false;
    updateOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          <Button>
            <PlusIcon data-icon="inline-start" />
            {triggerLabel}
          </Button>
        </DialogTrigger>
      )}
      {/* flex column + overflow-hidden: the header and the form's own footer
          stay pinned, and only the fields area in between scrolls — this
          form is taller than the other dialogs in the app (appointment
          fields + the full PatientPicker, including its inline new-patient
          fields), tall enough to clip against the viewport on shorter
          screens without an explicit scroll area. */}
      <DialogContent
        className={cn(
          "flex max-h-[85vh] flex-col overflow-hidden",
          slotChosen ? "sm:max-w-3xl" : "sm:max-w-2xl",
        )}
      >
        <DialogHeader>
          <DialogTitle>Nueva cita</DialogTitle>
        </DialogHeader>
        <AppointmentForm
          layout={slotChosen ? "summary" : "columns"}
          action={createAppointmentFromAgendaAction}
          submitLabel="Crear cita"
          submitIcon={<PlusIcon data-icon="inline-start" />}
          practitioners={practitioners}
          defaultDate={defaultDate}
          defaultTime={defaultTime}
          defaultDurationMinutes={defaultDurationMinutes}
          defaultPractitionerId={defaultPractitionerId}
          suggestSlots={!slotChosen}
          listDayFreeSlots={listDayFreeSlots}
          onCancel={slotChosen ? () => setOpen(false) : undefined}
          onDirtyChange={(dirty) => {
            dirtyRef.current = dirty;
          }}
          onSuccess={() => {
            closeAfterSave();
            onCreated?.();
          }}
        >
          <PatientPicker />
        </AppointmentForm>
      </DialogContent>
    </Dialog>
  );
}
