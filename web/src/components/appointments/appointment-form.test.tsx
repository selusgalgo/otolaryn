import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { AppointmentForm } from "./appointment-form";
import { PatientPicker } from "./patient-picker";
import type { Booking } from "@/lib/booking";
import type { Appointment } from "@/lib/types";

vi.mock("@/lib/actions/patients", () => ({
  searchPatientsAction: async () => [],
  listInsuranceOptionsAction: async () => [],
}));

const practitioners = [
  { id: "doc", label: "Dr. Ruiz", firstName: "Ana", lastName: "Ruiz" },
];
const doctors = [
  ...practitioners,
  { id: "otro", label: "Dra. Gil", firstName: "Eva", lastName: "Gil" },
];
const booking: Booking = {
  dateKey: "2030-01-07",
  time: "09:45",
  durationMinutes: 30,
  practitioners,
  practitionerId: "doc",
};

type FormProps = React.ComponentProps<typeof AppointmentForm>;
const form = (props: Partial<FormProps>) => (
  <AppointmentForm action={vi.fn()} submitLabel="Crear cita" {...props} />
);
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Crear cita" }));

describe("AppointmentForm con la hora ya elegida", () => {
  it("resume la cita y envía esos datos", async () => {
    const action = vi.fn().mockResolvedValue({});
    render(form({ action, booking }));

    expect(screen.getByText("09:45 – 10:15")).toBeInTheDocument();
    expect(screen.getByText("Dr. Ruiz")).toBeInTheDocument();
    expect(screen.queryByLabelText("Fecha")).not.toBeInTheDocument();

    submit();
    await waitFor(() => expect(action).toHaveBeenCalled());
    const data = action.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(data)).toMatchObject({
      date: "2030-01-07",
      time: "09:45",
      durationMinutes: "30",
      practitionerId: "doc",
    });
  });

  it("pide el profesional si hay varios libres", async () => {
    const action = vi.fn().mockResolvedValue({});
    const several = {
      ...booking,
      practitioners: doctors,
      practitionerId: undefined,
    };
    const { rerender } = render(form({ action, booking: several }));
    expect(screen.getByText("Por elegir")).toBeInTheDocument();
    submit();
    expect(
      await screen.findByText("Selecciona un profesional antes de guardar."),
    ).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Profesional"), {
      target: { value: "otro" },
    });
    // Al elegirlo, el aviso se va sin tener que volver a guardar.
    await waitFor(() =>
      expect(
        screen.queryByText("Selecciona un profesional antes de guardar."),
      ).not.toBeInTheDocument(),
    );
    submit();
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect((action.mock.calls[0][1] as FormData).get("practitionerId")).toBe(
      "otro",
    );

    // Con otra hora en la que el elegido no está libre, hay que volver a elegir.
    rerender(
      form({
        action,
        booking: {
          ...several,
          time: "12:00",
          practitioners: [
            practitioners[0],
            { ...doctors[1], id: "tercero", label: "Dr. Sanz" },
          ],
        },
      }),
    );
    expect(screen.getByText("Por elegir")).toBeInTheDocument();
  });

  it("enseña el error de la hora junto al resumen y lo quita al elegir otra, sin borrar lo escrito", async () => {
    const message = "Ese profesional ya tiene una cita que se solapa";
    const action = vi
      .fn()
      .mockResolvedValue({ fieldErrors: { practitionerId: message } });
    const { rerender } = render(form({ action, booking }));
    fireEvent.change(screen.getByLabelText("Notas"), {
      target: { value: "Trae informe" },
    });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);

    rerender(form({ action, booking: { ...booking, time: "11:00" } }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("11:00 – 11:30")).toBeInTheDocument();
    submit();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(Object.fromEntries(action.mock.calls[1][1])).toMatchObject({
      time: "11:00",
      notes: "Trae informe",
    });
  });

  it("si el paciente nuevo se creó pero la cita no, queda elegido para no repetirlo", async () => {
    const action = vi.fn().mockResolvedValue({
      error: "Esa hora se acaba de ocupar",
      createdPatient: {
        id: "p9",
        firstName: "Marta",
        lastName: "Gil",
        documentId: null,
        phone: "600111222",
        phone2: null,
      },
    });
    render(form({ action, booking, children: <PatientPicker /> }));
    fireEvent.change(screen.getByLabelText(/Buscar paciente/), {
      target: { value: "Marta Gil" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Crear paciente/ }));
    submit();
    expect(await screen.findByText("Marta Gil")).toBeInTheDocument();
    expect((action.mock.calls[0][1] as FormData).get("mode")).toBe("new");

    submit();
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(Object.fromEntries(action.mock.calls[1][1])).toMatchObject({
      mode: "existing",
      patientId: "p9",
    });
  });
});

describe("AppointmentForm al editar una cita confirmada", () => {
  const confirmed: Appointment = {
    id: "c1",
    tenantId: "t",
    patientId: "p1",
    practitionerId: "doc",
    practitionerName: "Ana Ruiz",
    practitionerHonorific: "Dr.",
    patientName: "Marta Gil",
    scheduledAt: "2030-01-07T09:00:00.000Z",
    durationMinutes: 30,
    status: "confirmed",
    notes: null,
    outOfHoursUrgent: false,
    appointmentTypeId: null,
    createdAt: "2030-01-01T00:00:00Z",
  };

  async function save(changes: Record<string, string>) {
    const success = vi.spyOn(toast, "success").mockReturnValue("");
    render(
      form({
        action: vi.fn().mockResolvedValue({ success: true }),
        initialValues: confirmed,
        showStatus: true,
        practitioners,
      }),
    );
    for (const [label, value] of Object.entries(changes)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    submit();
    await waitFor(() => expect(success).toHaveBeenCalled());
    const message = success.mock.calls[0][0] as string;
    success.mockRestore();
    return message;
  }

  it("confirma el cambio aunque la cita ya no esté en pantalla al guardar", async () => {
    // Al pasarla a otro día desde Inicio, su fila y el formulario desaparecen
    // en cuanto responde el servidor.
    const success = vi.spyOn(toast, "success").mockReturnValue("");
    let saved: (state: { success: true }) => void = () => {};
    const action = vi.fn(
      () => new Promise<{ success: true }>((resolve) => (saved = resolve)),
    );
    const { unmount } = render(
      form({ action, booking, confirmationPatientName: "Ana Gil" }),
    );
    submit();
    await waitFor(() => expect(action).toHaveBeenCalled());
    unmount();
    saved({ success: true });
    await waitFor(() =>
      expect(success).toHaveBeenCalledWith(
        "Cita creada para Ana Gil · 7 ene 2030, 9:45.",
      ),
    );
    success.mockRestore();
  });

  it("avisa de que vuelve a estar Programada si cambia de hora", async () => {
    expect(await save({ Hora: "11:00" })).toMatch(/Vuelve a estar Programada/);
  });

  it("cambia la duración con los botones de la clínica", async () => {
    const action = vi.fn().mockResolvedValue({});
    const onDirtyChange = vi.fn();
    render(
      form({
        action,
        initialValues: confirmed,
        practitioners,
        durationOptions: [15, 30, 45],
        onDirtyChange,
      }),
    );
    expect(screen.getByRole("button", { name: "30 min" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "45 min" }));
    // Se marca al comparar los valores, no por el clic en sí.
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    submit();
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect((action.mock.calls[0][1] as FormData).get("durationMinutes")).toBe(
      "45",
    );
  });

  it("no avisa si la hora es la misma o se elige otro estado", async () => {
    expect(await save({ Notas: "Trae informe" })).not.toMatch(/Programada/);
    cleanup();
    expect(await save({ Hora: "11:00", Estado: "completed" })).not.toMatch(
      /Programada/,
    );
  });
});

describe("AppointmentForm: tipo de cita", () => {
  const types = [
    {
      id: "t1",
      name: "Revisión",
      durationMinutes: 15,
      practitionerIds: [],
      whatsapp: false,
    },
  ];
  const base: Appointment = {
    id: "c2",
    tenantId: "t",
    patientId: "p1",
    practitionerId: "doc",
    practitionerName: "Ana Ruiz",
    practitionerHonorific: "Dr.",
    patientName: "Marta Gil",
    scheduledAt: "2030-01-07T09:00:00.000Z",
    durationMinutes: 30,
    status: "scheduled",
    notes: null,
    outOfHoursUrgent: false,
    appointmentTypeId: null,
    createdAt: "2030-01-01T00:00:00Z",
  };

  it("al darla, lo resume y lo envía", async () => {
    const action = vi.fn().mockResolvedValue({});
    render(
      form({
        action,
        booking: {
          ...booking,
          appointmentTypeId: "t1",
          appointmentTypeName: "Revisión",
        },
      }),
    );
    expect(screen.getByText("Tipo de cita")).toBeInTheDocument();
    expect(screen.getByText("Revisión")).toBeInTheDocument();
    submit();
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect((action.mock.calls[0][1] as FormData).get("appointmentTypeId")).toBe(
      "t1",
    );
  });

  it("al editarla, elegir uno propone su duración, que se puede cambiar", async () => {
    const action = vi.fn().mockResolvedValue({});
    render(
      form({
        action,
        initialValues: base,
        practitioners,
        durationOptions: [15, 30, 45],
        appointmentTypes: types,
      }),
    );
    fireEvent.change(screen.getByLabelText("Tipo de cita"), {
      target: { value: "t1" },
    });
    expect(screen.getByText("Dura 15 min")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "45 min" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Cambiar la duración" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "45 min" }));
    submit();
    await waitFor(() => expect(action).toHaveBeenCalled());
    const data = action.mock.calls[0][1] as FormData;
    expect(data.get("appointmentTypeId")).toBe("t1");
    expect(data.get("durationMinutes")).toBe("45");
  });

  it("si la cita dura otra cosa que su tipo, lo dice", () => {
    render(
      form({
        initialValues: {
          ...base,
          durationMinutes: 30,
          appointmentTypeId: "t1",
          appointmentTypeName: "Revisión",
        },
        practitioners,
        durationOptions: [15, 30, 45],
        appointmentTypes: types,
      }),
    );
    expect(screen.getByText("Dura 30 min, en vez de 15")).toBeInTheDocument();
  });

  it("conserva uno que ya salió del catálogo", () => {
    render(
      form({
        initialValues: {
          ...base,
          appointmentTypeId: "viejo",
          appointmentTypeName: "Cura",
        },
        practitioners,
        appointmentTypes: types,
      }),
    );
    const select = screen.getByLabelText("Tipo de cita");
    expect(select).toHaveValue("viejo");
    expect(select).toHaveTextContent("Cura");
  });
});
