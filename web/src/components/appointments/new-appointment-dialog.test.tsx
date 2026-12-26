import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NewAppointmentDialog } from "./new-appointment-dialog";
import type { PractitionerOption } from "@/lib/practitioners";

const getMonth = vi.fn();
const createFromAgenda = vi.fn();
const createForPatient = vi.fn();
vi.mock("@/lib/actions/appointments", () => ({
  getBookingMonthAction: (...args: unknown[]) => getMonth(...args),
  createAppointmentFromAgendaAction: (...args: unknown[]) =>
    createFromAgenda(...args),
  createAppointmentAction: (...args: unknown[]) => createForPatient(...args),
}));
vi.mock("@/lib/actions/patients", () => ({
  searchPatientsAction: async () => [],
  listInsuranceOptionsAction: async () => [],
}));

const practitioners: PractitionerOption[] = [
  { id: "doc", label: "Dra. Ana Pérez", firstName: "Ana", lastName: "Pérez" },
  { id: "otro", label: "Dr. Luis Gil", firstName: "Luis", lastName: "Gil" },
];
const month = {
  // Jueves 17 de enero de 2030, a las 10:00.
  appointments: [
    {
      scheduledAt: "2030-01-17T10:00:00+01:00",
      durationMinutes: 30,
      status: "scheduled",
      practitionerId: "doc",
    },
  ],
  schedule: {
    days: [0, 1, 2, 3, 4].map((weekday) => ({
      weekday,
      slots: [{ startTime: "09:00", endTime: "18:00" }],
    })),
  },
  defaultDurationMinutes: 20,
  durationOptions: [20, 40],
};

function open(
  props: Partial<React.ComponentProps<typeof NewAppointmentDialog>> = {},
) {
  render(
    <NewAppointmentDialog
      practitioners={practitioners}
      defaultDate="2030-01-17"
      {...props}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Nueva cita" }));
}
const hour = (time: string) =>
  screen.findByRole("button", { name: new RegExp(`^${time}`) });

beforeEach(() => {
  vi.resetAllMocks();
  getMonth.mockResolvedValue(month);
});

describe("«Nueva cita» en dos pasos", () => {
  // Un profesional solo da citas para sí: no hay lista de profesionales.
  it.each([
    [practitioners, "Paso 1 de 2 · Elige profesional, día y hora"],
    [[practitioners[0]], "Paso 1 de 2 · Elige día y hora"],
    [null, "Paso 1 de 2 · Elige día y hora"],
  ])("el paso 1 solo pide lo que se puede elegir", async (list, text) => {
    open({ practitioners: list });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  // Tras firmar una consulta.
  it("propone «Revisión» con quien le ha visto, y se puede quitar", async () => {
    getMonth.mockResolvedValue({
      ...month,
      appointmentTypes: [
        {
          id: "t1",
          name: "Primera visita",
          durationMinutes: 40,
          practitionerIds: [],
        },
        {
          id: "t2",
          name: "Revisión",
          durationMinutes: 15,
          practitionerIds: ["doc"],
        },
      ],
    });
    open({ suggestReviewWith: "doc" });
    const type = await screen.findByLabelText("Tipo de cita");
    expect(type).toHaveValue("t2");
    expect(screen.getByRole("button", { name: /Ana Pérez/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    fireEvent.click(await hour("09:15"));
    expect(screen.getByText("09:15 – 09:30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    fireEvent.change(type, { target: { value: "" } });
    expect(type).toHaveValue("");
  });

  it("no propone una revisión que ese profesional no atiende", async () => {
    getMonth.mockResolvedValue({
      ...month,
      appointmentTypes: [
        {
          id: "t2",
          name: "Revisión",
          durationMinutes: 15,
          practitionerIds: ["otro"],
        },
      ],
    });
    open({ suggestReviewWith: "doc" });
    expect(await screen.findByLabelText("Tipo de cita")).toHaveValue("");
  });

  it("tras firmar una consulta, el botón dice «Dar la próxima cita» y abre lo mismo con el paciente ya puesto", async () => {
    render(
      <NewAppointmentDialog
        practitioners={practitioners}
        defaultDate="2030-01-17"
        patient={{ id: "p1", name: "Ana Prueba" }}
        triggerLabel="Dar la próxima cita"
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Nueva cita" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Dar la próxima cita" }),
    );
    expect(screen.getByText(/^Paso 1 de 2/)).toBeInTheDocument();
    expect(await hour("09:20")).toBeInTheDocument();
  });

  it("empieza por profesional, día y hora, con la duración de la clínica", async () => {
    open();
    expect(screen.getByText(/^Paso 1 de 2/)).toBeInTheDocument();
    expect(await hour("09:20")).toHaveTextContent("2 libres");
    expect(await hour("10:00")).toHaveTextContent("1 libre");
    expect(
      screen
        .getAllByRole("button", { name: /^\d+ min$/ })
        .map((b) => b.textContent),
    ).toEqual(["20 min", "40 min"]);
    expect(screen.getByRole("button", { name: "20 min" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(getMonth).toHaveBeenCalledWith(2030, 0);
    expect(screen.queryByLabelText(/Buscar paciente/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Ana Pérez/ }));
    expect(await hour("09:20")).toHaveTextContent("20 min");
    expect(
      screen.queryByRole("button", { name: /^10:00/ }),
    ).not.toBeInTheDocument();
  });

  it("al elegir la hora pasa al paciente, y volver no borra lo escrito", async () => {
    open();
    fireEvent.click(await hour("10:00"));
    expect(screen.getByText(/^Paso 2 de 2/)).toBeInTheDocument();
    expect(screen.getByText("10:00 – 10:20")).toBeInTheDocument();
    const search = screen.getByLabelText(/Buscar paciente/);
    expect(search).toHaveFocus();
    fireEvent.change(search, { target: { value: "Marta" } });

    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(screen.getByText(/^Paso 1 de 2/)).toBeInTheDocument();
    expect(getMonth).toHaveBeenCalledTimes(2);
    fireEvent.click(await hour("11:00"));
    expect(screen.getByText("11:00 – 11:20")).toBeInTheDocument();
    expect(screen.getByLabelText(/Buscar paciente/)).toHaveValue("Marta");
  });

  it("en otro mes no ofrece horas hasta tener sus citas", async () => {
    // El 18 de febrero también es laborable; el 17, domingo.
    open({ defaultDate: "2030-01-18" });
    await hour("09:00");
    let resolve: (value: typeof month) => void = () => {};
    getMonth.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(screen.getByText("Buscando horas libres…")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^09:00/ }),
    ).not.toBeInTheDocument();
    expect(getMonth).toHaveBeenLastCalledWith(2030, 1);
    resolve({ ...month, appointments: [] });
    expect(await hour("09:00")).toBeInTheDocument();
  });

  it("si no puede cargar las horas lo dice y deja reintentar", async () => {
    getMonth.mockRejectedValueOnce(new Error("red"));
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se han podido cargar las horas libres.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await hour("09:00")).toBeInTheDocument();
  });

  it("desde una ficha solo queda confirmar, y al crearla se cierra", async () => {
    createForPatient.mockResolvedValue({ success: true });
    const onCreated = vi.fn();
    open({ patient: { id: "p1", name: "Marta Gil" }, onCreated });
    fireEvent.click(await hour("10:00"));
    expect(screen.getByText("Marta Gil")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Buscar paciente/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Crear cita" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const [patientId, , data] = createForPatient.mock.calls[0];
    expect(patientId).toBe("p1");
    expect(Object.fromEntries(data as FormData)).toMatchObject({
      date: "2030-01-17",
      time: "10:00",
      durationMinutes: "20",
      practitionerId: "otro",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("un profesional solo ve su agenda", async () => {
    open({ practitioners: null });
    await hour("09:00");
    expect(screen.queryByText("Todos los profesionales")).toBeNull();
    expect(screen.queryByRole("button", { name: /^10:00/ })).toBeNull();
  });
});
