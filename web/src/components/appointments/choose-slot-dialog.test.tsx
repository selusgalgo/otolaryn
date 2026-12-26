import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Appointment } from "@/lib/types";
import { AppointmentForm } from "./appointment-form";

const getMonth = vi.fn();
vi.mock("@/lib/actions/appointments", () => ({
  getBookingMonthAction: (...args: unknown[]) => getMonth(...args),
}));

const practitioners = [
  { id: "doc", label: "Dra. Ana Pérez", firstName: "Ana", lastName: "Pérez" },
  { id: "otro", label: "Dr. Luis Gil", firstName: "Luis", lastName: "Gil" },
];
// Jueves 17 de enero de 2030, a las 10:00.
const appointment = {
  id: "a1",
  patientId: "p1",
  practitionerId: "doc",
  scheduledAt: "2030-01-17T10:00:00+01:00",
  durationMinutes: 30,
  status: "scheduled",
  notes: null,
  appointmentTypeId: null,
} as Appointment;
const taken = (id: string, time: string) => ({
  id,
  scheduledAt: `2030-01-17T${time}:00+01:00`,
  durationMinutes: 30,
  status: "scheduled",
  practitionerId: "doc",
});

const action = vi.fn();
const onDirtyChange = vi.fn();

async function openSlots() {
  render(
    <AppointmentForm
      action={action}
      initialValues={appointment}
      submitLabel="Guardar cambios"
      practitioners={practitioners}
      durationOptions={[30]}
      onDirtyChange={onDirtyChange}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Ver huecos libres" }));
  return within(await screen.findByRole("dialog"));
}

beforeEach(() => {
  vi.resetAllMocks();
  action.mockResolvedValue({ success: true });
  getMonth.mockResolvedValue({
    appointments: [taken("a1", "10:00"), taken("a2", "11:00")],
    schedule: {
      days: [0, 1, 2, 3, 4].map((weekday) => ({
        weekday,
        slots: [{ startTime: "09:00", endTime: "14:00" }],
      })),
    },
    defaultDurationMinutes: 30,
    durationOptions: [30],
    appointmentTypes: [],
  });
});

// Cambiar una cita era escribir fecha y hora sin saber qué estaba libre.
describe("«Ver huecos libres» al editar una cita", () => {
  it("abre en el día y con quien la lleva; su propio hueco cuenta como libre", async () => {
    const dialog = await openSlots();
    expect(
      await dialog.findByRole("button", { name: /^10:00/ }),
    ).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: /^11:00/ })).toBeNull();
    expect(dialog.getByRole("button", { name: /Ana Pérez/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("al elegir un hueco rellena el formulario, y solo cambia al guardar", async () => {
    const dialog = await openSlots();
    fireEvent.click(await dialog.findByRole("button", { name: /^12:00/ }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByLabelText("Fecha")).toHaveValue("2030-01-17");
    expect(screen.getByLabelText("Hora")).toHaveValue("12:00");
    expect(
      screen.getByRole("button", { name: "Ver huecos libres" }),
    ).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
    // Al cerrar sin guardar se avisa.
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));

    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(
      Object.fromEntries(action.mock.calls[0][1] as FormData),
    ).toMatchObject({
      date: "2030-01-17",
      time: "12:00",
      practitionerId: "doc",
      durationMinutes: "30",
    });
  });

  it("una urgencia fuera de horario se guarda como tal, salvo que luego se cambie la hora", async () => {
    const dialog = await openSlots();
    fireEvent.click(await dialog.findByRole("button", { name: "Otra hora" }));
    fireEvent.change(dialog.getByLabelText("Otra hora"), {
      target: { value: "16:00" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Elegir" }));
    fireEvent.click(dialog.getByRole("button", { name: "Dar como urgencia" }));

    const note = "Se guardará como urgencia fuera de horario.";
    expect(await screen.findByText(note)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Hora"), {
      target: { value: "12:30" },
    });
    expect(screen.queryByText(note)).toBeNull();
  });
});
