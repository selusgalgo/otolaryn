"use client";

import { useId, type ReactNode } from "react";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import { MobileFold } from "@/components/ui/mobile-fold";
import { NativeSelect } from "@/components/ui/native-select";
import {
  DayFreeSlots,
  type FreeSlot,
  type TimeCheck,
} from "@/components/appointments/day-free-slots";
import { DurationPicker } from "@/components/appointments/duration-picker";
import { NavItem, type NavTarget } from "@/components/appointments/nav-item";
import { OccupancyCalendar } from "@/components/appointments/occupancy-calendar";
import { TypeDuration } from "@/components/appointments/type-duration";
import {
  groupByClinicDay,
  hasPractitionerChoice,
  typeRoster,
  type Booking,
} from "@/lib/booking";
import { parseDateKey } from "@/lib/calendar-grid";
import { clinicTimeInputValue } from "@/lib/clinic-time";
import {
  ENDED_DAY_LABEL,
  OCCUPANCY_DOTS,
  canBookAt,
  closedDayMessage,
  computeDayFreeSlots,
  computeDayOccupancy,
  overlapsAppointments,
  practitionersFreeAt,
  type OccupancyAppointment,
} from "@/lib/occupancy";
import type { PractitionerOption } from "@/lib/practitioners";
import type { AppointmentType, Schedule } from "@/lib/types";
import { cn } from "@/lib/utils";

interface SlotPickerProps {
  year: number;
  month: number; // 0-indexed, JS Date convention
  // Las citas del mes de todos los profesionales, también con uno filtrado:
  // los puntos de cada uno las necesitan.
  appointments: OccupancyAppointment[];
  schedule: Schedule;
  // null: rol profesional, que solo ve su propia agenda.
  practitioners?: PractitionerOption[] | null;
  practitionerId?: string;
  duration: number;
  onDurationChange: (minutes: number) => void;
  durationOptions: number[];
  // La de la clínica: la que vuelve al quitar el tipo.
  defaultDuration: number;
  // El catálogo de tipos de cita. Elegir uno pone su duración (cambiarla se
  // pide aparte) y deja solo a quien lo atiende.
  appointmentTypes?: AppointmentType[];
  appointmentTypeId?: string;
  onAppointmentTypeChange?: (id: string) => void;
  todayKey: string;
  activeKey: string;
  // Marca un día del mes visible.
  onSelectDay: (dateKey: string) => void;
  // A dónde llevan un profesional y un día de otro mes.
  navigate: (dateKey: string, practitionerId?: string) => NavTarget;
  onPick: (booking: Booking) => void;
  // Sustituye a las horas libres mientras no se puedan calcular.
  hoursStatus?: ReactNode;
  // En el móvil, con quién, qué tipo y cuánto dura, y las horas libres, van
  // plegados tras una línea: en la Agenda, donde lo primero que se busca son
  // las citas del día, que quedaban a pantalla y media. En el modal de «Nueva
  // cita» no: ahí elegirlos es justo lo que se viene a hacer.
  foldOnMobile?: boolean;
}

function Fold({
  enabled,
  children,
  ...fold
}: {
  enabled?: boolean;
  summary: string;
  action: string;
  children: ReactNode;
}) {
  return enabled ? <MobileFold {...fold}>{children}</MobileFold> : children;
}

// Con quién y cuánto dura (izquierda), qué día (centro) y a qué hora
// (derecha). Lo comparten la Agenda y el modal de «Nueva cita», para que dar
// una cita sea igual desde cualquier sitio.
export function SlotPicker({
  year,
  month,
  appointments: allAppointments,
  schedule,
  practitioners,
  practitionerId,
  duration,
  onDurationChange,
  durationOptions,
  defaultDuration,
  appointmentTypes = [],
  appointmentTypeId,
  onAppointmentTypeChange,
  todayKey,
  activeKey,
  onSelectDay,
  navigate,
  onPick,
  hoursStatus,
  foldOnMobile,
}: SlotPickerProps) {
  const typeFieldId = useId();
  const activeDate = parseDateKey(activeKey);
  const appointmentType = appointmentTypes.find(
    (t) => t.id === appointmentTypeId,
  );
  // Con un tipo elegido, solo quien lo atiende (vacío: cualquiera).
  const roster = typeRoster(practitioners, appointmentType);
  // El profesional filtrado no atiende el tipo elegido.
  const typeExcludes =
    !!appointmentType &&
    !!practitionerId &&
    !!roster &&
    !roster.some((p) => p.id === practitionerId);
  const appointmentsByDay = groupByClinicDay(
    practitionerId
      ? allAppointments.filter((a) => a.practitionerId === practitionerId)
      : allAppointments,
  );
  const dayAppointments = appointmentsByDay.get(activeKey) ?? [];
  const allDayAppointments = practitionerId
    ? (groupByClinicDay(allAppointments).get(activeKey) ?? [])
    : dayAppointments;
  // Solo con "Todos": hay varias agendas en paralelo que sumar.
  const rosterIds = practitionerId ? undefined : roster?.map((p) => p.id);
  // De quién son el horario y las ausencias que cuentan. Un profesional no
  // elige a nadie: `schedule` ya es el suyo.
  const calendarIds = practitionerId ? [practitionerId] : rosterIds;
  const nobodyToBook = rosterIds?.length === 0 || typeExcludes;

  const emptyDay = computeDayOccupancy(activeDate, [], schedule, calendarIds);
  const isClosed = emptyDay === "closed";
  const slots: FreeSlot[] = nobodyToBook
    ? []
    : computeDayFreeSlots(
        activeDate,
        dayAppointments,
        schedule,
        duration,
        calendarIds,
      ).map((time) => ({
        time,
        practitionerIds: rosterIds
          ? practitionersFreeAt(
              activeDate,
              time,
              duration,
              dayAppointments,
              schedule,
              rosterIds,
            )
          : null,
      }));
  const emptyMessage = isClosed
    ? `${closedDayMessage(activeDate, schedule, calendarIds)}.`
    : activeKey < todayKey
      ? "Este día ya ha pasado."
      : typeExcludes
        ? `Este profesional no atiende «${appointmentType?.name}».`
        : nobodyToBook
          ? appointmentType
            ? `Nadie atiende «${appointmentType.name}».`
            : "No hay profesionales a los que dar cita."
          : emptyDay === "ended"
            ? "La jornada de hoy ha terminado."
            : "No quedan huecos libres este día.";

  // Una hora escrita a mano, con las mismas reglas que las de la lista; si no
  // se puede dar, por qué. Si solo falla el horario (no un solape), con quién
  // se podría dar como urgencia fuera de horario. Y si ya ha pasado.
  function checkTime(time: string): TimeCheck {
    const past =
      activeKey < todayKey ||
      (activeKey === todayKey &&
        time < clinicTimeInputValue(new Date().toISOString()));
    const urgentFor = (ids: string[] | null): FreeSlot | undefined => {
      if (!ids) {
        return overlapsAppointments(time, duration, dayAppointments)
          ? undefined
          : { time, practitionerIds: null };
      }
      const free = ids.filter(
        (id) =>
          !overlapsAppointments(
            time,
            duration,
            dayAppointments.filter((a) => a.practitionerId === id),
          ),
      );
      return free.length > 0 ? { time, practitionerIds: free } : undefined;
    };

    if (!canBookAt(activeDate, time, 1, [], schedule)) {
      return {
        error: practitioners
          ? "La clínica no atiende a esa hora."
          : "No hay consulta a esa hora.",
        urgent: urgentFor(rosterIds ?? null),
        past,
      };
    }
    if (!rosterIds) {
      const bookable = (appointments: OccupancyAppointment[]) =>
        canBookAt(
          activeDate,
          time,
          duration,
          appointments,
          schedule,
          practitionerId,
        );
      if (bookable(dayAppointments)) {
        return { slot: { time, practitionerIds: null }, past };
      }
      if (bookable([])) {
        return {
          error: `Una cita de ${duration} min a esa hora se solapa con otra.`,
          past,
        };
      }
      return {
        error: practitioners
          ? "Este profesional no está disponible a esa hora."
          : `Una cita de ${duration} min a esa hora coincide con una ausencia.`,
        urgent: urgentFor(null),
        past,
      };
    }
    const free = practitionersFreeAt(
      activeDate,
      time,
      duration,
      dayAppointments,
      schedule,
      rosterIds,
    );
    return free.length > 0
      ? { slot: { time, practitionerIds: free }, past }
      : {
          error: `Nadie tiene libres ${duration} min a esa hora.`,
          urgent: urgentFor(rosterIds),
          past,
        };
  }

  // Con quién puede ser la cita: el filtrado o, con "Todos", los que están
  // libres. Si solo hay uno, ya está elegido.
  function pick(slot: FreeSlot) {
    const bookable =
      roster?.filter((p) =>
        slot.practitionerIds
          ? slot.practitionerIds.includes(p.id)
          : p.id === practitionerId,
      ) ?? null;
    onPick({
      dateKey: activeKey,
      time: slot.time,
      durationMinutes: duration,
      practitioners: bookable,
      practitionerId: bookable?.length === 1 ? bookable[0].id : undefined,
      ...(slot.outOfHoursUrgent ? { outOfHoursUrgent: true } : {}),
      ...(appointmentType
        ? {
            appointmentTypeId: appointmentType.id,
            appointmentTypeName: appointmentType.name,
          }
        : {}),
    });
  }

  const durationPicker = (
    <DurationPicker
      options={durationOptions}
      value={duration}
      onChange={onDurationChange}
    />
  );

  return (
    <div className="divide-y lg:grid lg:grid-cols-[250px_minmax(0,1fr)_240px] lg:divide-x lg:divide-y-0">
      <div className="p-4">
        <Fold
          enabled={foldOnMobile}
          action="Cambiar"
          summary={[
            practitioners &&
              hasPractitionerChoice(practitioners, practitionerId) &&
              (practitioners.find((p) => p.id === practitionerId)?.label ??
                "Todos los profesionales"),
            appointmentTypes.length > 0 &&
              (appointmentType?.name ?? "Sin tipo"),
            `${duration} min`,
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          <div className="space-y-5">
            {/* Solo admin/recepción: un profesional no tiene a nadie más por
            quien filtrar, ni hay a quién elegir si solo la pasa uno. El punto de cada uno dice cómo tiene el día
            activo. */}
            {practitioners &&
              hasPractitionerChoice(practitioners, practitionerId) && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold">Profesional</h2>
                  <div className="max-h-80 space-y-2 overflow-y-auto">
                    <NavItem
                      to={navigate(activeKey)}
                      aria-current={practitionerId ? undefined : "true"}
                      className={cn(
                        "flex min-h-10 w-full items-center rounded-lg border px-3 text-left text-sm transition-colors",
                        practitionerId
                          ? "border-input bg-background hover:bg-muted"
                          : "border-primary bg-primary/5 text-primary",
                      )}
                    >
                      Todos los profesionales
                    </NavItem>
                    {practitioners
                      .filter(
                        (p) =>
                          p.id === practitionerId ||
                          roster?.some((r) => r.id === p.id),
                      )
                      .map((p) => {
                        const selected = practitionerId === p.id;
                        const status = computeDayOccupancy(
                          activeDate,
                          allDayAppointments,
                          schedule,
                          [p.id],
                        );
                        const dot =
                          status === "closed"
                            ? {
                                label: "No pasa consulta este día",
                                dot: "bg-border",
                              }
                            : status === "ended"
                              ? { label: ENDED_DAY_LABEL, dot: "bg-border" }
                              : OCCUPANCY_DOTS[status];
                        return (
                          <NavItem
                            key={p.id}
                            to={navigate(activeKey, p.id)}
                            aria-current={selected ? "true" : undefined}
                            className={cn(
                              "flex min-h-10 w-full items-center gap-2 rounded-lg border py-1 pr-3 pl-2 text-left text-sm transition-colors",
                              selected
                                ? "border-primary bg-primary/5 text-primary"
                                : "border-input bg-background hover:bg-muted",
                            )}
                          >
                            <InitialsAvatar
                              firstName={p.firstName}
                              lastName={p.lastName}
                              size="sm"
                              variant="doctor"
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {p.label}
                            </span>
                            <span
                              title={dot.label}
                              className={cn(
                                "size-2.5 shrink-0 rounded-full",
                                dot.dot,
                              )}
                            />
                          </NavItem>
                        );
                      })}
                  </div>
                </section>
              )}
            {appointmentTypes.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold">
                  <label htmlFor={typeFieldId}>Tipo de cita</label>
                </h2>
                <NativeSelect
                  id={typeFieldId}
                  value={appointmentType?.id ?? ""}
                  onChange={(e) => {
                    onAppointmentTypeChange?.(e.target.value);
                    const chosen = appointmentTypes.find(
                      (t) => t.id === e.target.value,
                    );
                    onDurationChange(
                      chosen?.durationMinutes ?? defaultDuration,
                    );
                  }}
                >
                  <option value="">Sin tipo</option>
                  {appointmentTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} · {t.durationMinutes} min
                    </option>
                  ))}
                </NativeSelect>
                {appointmentType && (
                  <TypeDuration
                    key={appointmentType.id}
                    type={appointmentType}
                    minutes={duration}
                    onReset={() =>
                      onDurationChange(appointmentType.durationMinutes)
                    }
                  >
                    {durationPicker}
                  </TypeDuration>
                )}
              </section>
            )}
            {!appointmentType && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold">Duración de la cita</h2>
                {durationPicker}
              </section>
            )}
          </div>
        </Fold>
      </div>

      <div className="p-4">
        <OccupancyCalendar
          year={year}
          month={month}
          appointmentsByDay={appointmentsByDay}
          schedule={schedule}
          practitionerIds={calendarIds}
          todayKey={todayKey}
          activeKey={activeKey}
          onSelectDay={onSelectDay}
          dayTarget={(dateKey) => navigate(dateKey, practitionerId)}
        />
      </div>

      <div className="p-4">
        <Fold
          enabled={foldOnMobile}
          action="Ver"
          summary={
            slots.length === 0
              ? "Sin horas libres este día"
              : slots.length === 1
                ? "1 hora libre este día"
                : `${slots.length} horas libres este día`
          }
        >
          <DayFreeSlots
            dateKey={activeKey}
            slots={slots}
            emptyMessage={emptyMessage}
            durationMinutes={duration}
            countFree={hasPractitionerChoice(practitioners, practitionerId)}
            onPick={pick}
            // También en un día cerrado: una urgencia se puede dar igual.
            checkTime={nobodyToBook ? undefined : checkTime}
            status={hoursStatus}
          />
        </Fold>
      </div>
    </div>
  );
}
