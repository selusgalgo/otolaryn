import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppointmentForm } from "./appointment-form";

const getDefaultDuration = vi.fn();
const getNextFreeSlots = vi.fn();
const getDayFreeSlots = vi.fn();
vi.mock("@/lib/actions/appointments", () => ({
  getAppointmentDefaultDurationAction: (...args: unknown[]) =>
    getDefaultDuration(...args),
  getNextFreeSlotsAction: (...args: unknown[]) => getNextFreeSlots(...args),
  getDayFreeSlotsAction: (...args: unknown[]) => getDayFreeSlots(...args),
}));

const practitioners = [
  { id: "doc", label: "Dr. Ruiz", firstName: "Ana", lastName: "Ruiz" },
];

function renderForm(
  props: Partial<React.ComponentProps<typeof AppointmentForm>> = {},
) {
  return render(
    <AppointmentForm
      action={vi.fn()}
      submitLabel="Crear cita"
      practitioners={practitioners}
      defaultDate="2030-01-07"
      defaultPractitionerId="doc"
      suggestSlots
      {...props}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getDefaultDuration.mockResolvedValue(30);
  getNextFreeSlots.mockResolvedValue([]);
  getDayFreeSlots.mockResolvedValue([]);
});

describe("AppointmentForm con las horas libres de un día", () => {
  it("lista todas las horas de ese día separadas en mañana y tarde", async () => {
    getDayFreeSlots.mockResolvedValue(["09:00", "13:45", "14:00", "17:30"]);
    renderForm({ listDayFreeSlots: true });

    expect(
      await screen.findByText(/^Horarios libres del lunes,? 7 de enero$/),
    ).toBeInTheDocument();
    expect(getDayFreeSlots).toHaveBeenCalledWith("2030-01-07", "doc", 30);
    expect(getNextFreeSlots).not.toHaveBeenCalled();
    const morning = screen.getByRole("group", { name: "Mañana" });
    const afternoon = screen.getByRole("group", { name: "Tarde" });
    expect(morning).toHaveTextContent("09:00");
    expect(morning).toHaveTextContent("13:45");
    expect(morning).not.toHaveTextContent("14:00");
    expect(afternoon).toHaveTextContent("14:00");
    expect(afternoon).toHaveTextContent("17:30");
  });

  it("rellena la hora al elegir una y mantiene el día listado", async () => {
    getDayFreeSlots.mockResolvedValue(["09:00", "17:30"]);
    renderForm({ listDayFreeSlots: true });

    fireEvent.click(await screen.findByRole("button", { name: "17:30" }));

    expect(screen.getByLabelText("Hora")).toHaveValue("17:30");
    expect(screen.getByLabelText("Fecha")).toHaveValue("2030-01-07");
  });

  it("devuelve la fecha al día listado si se había cambiado a mano", async () => {
    getDayFreeSlots.mockResolvedValue(["09:00"]);
    renderForm({ listDayFreeSlots: true });
    const date = screen.getByLabelText("Fecha");
    fireEvent.change(date, { target: { value: "2030-01-09" } });

    fireEvent.click(await screen.findByRole("button", { name: "09:00" }));

    expect(date).toHaveValue("2030-01-07");
    expect(screen.getByLabelText("Hora")).toHaveValue("09:00");
  });

  it("vuelve a pedir las horas con la duración elegida", async () => {
    getDefaultDuration.mockResolvedValue(20);
    renderForm({ listDayFreeSlots: true });

    await waitFor(() =>
      expect(getDayFreeSlots).toHaveBeenLastCalledWith("2030-01-07", "doc", 20),
    );
  });

  it("avisa si no queda ningún hueco ese día", async () => {
    renderForm({ listDayFreeSlots: true });

    expect(
      await screen.findByText("No quedan huecos libres este día."),
    ).toBeInTheDocument();
  });

  it("pide elegir antes un profesional y no consulta nada hasta entonces", () => {
    renderForm({ listDayFreeSlots: true, defaultPractitionerId: undefined });

    expect(
      screen.getByText(
        "Selecciona un profesional para ver sus horarios libres.",
      ),
    ).toBeInTheDocument();
    expect(getDayFreeSlots).not.toHaveBeenCalled();
  });

  it("sin la opción sigue con los próximos 5 huecos", async () => {
    getNextFreeSlots.mockResolvedValue(["2030-01-07T08:00:00.000Z"]);
    renderForm();

    expect(await screen.findByText(/09:00/)).toBeInTheDocument();
    expect(screen.getByText("Próximos horarios libres")).toBeInTheDocument();
    expect(getNextFreeSlots).toHaveBeenCalledWith(
      "2030-01-07",
      5,
      "doc",
      expect.any(Number),
    );
    expect(getDayFreeSlots).not.toHaveBeenCalled();
  });
});

describe("AppointmentForm con la hora ya elegida", () => {
  const doctors = [
    ...practitioners,
    { id: "otro", label: "Dra. Gil", firstName: "Eva", lastName: "Gil" },
  ];
  const summaryProps = {
    layout: "summary",
    suggestSlots: false,
    defaultTime: "09:45",
    defaultDurationMinutes: 30,
  } as const;
  const submit = () =>
    fireEvent.click(screen.getByRole("button", { name: "Crear cita" }));

  it("resume la cita y envía esos datos, sin cambiar la duración por la de la clínica", async () => {
    getDefaultDuration.mockResolvedValue(15);
    const action = vi.fn().mockResolvedValue({});
    renderForm({ ...summaryProps, action });

    expect(screen.getByText("09:45 – 10:15")).toBeInTheDocument();
    expect(screen.getByText("Dr. Ruiz")).toBeInTheDocument();
    expect(screen.queryByLabelText("Fecha")).not.toBeInTheDocument();
    expect(getDefaultDuration).not.toHaveBeenCalled();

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
    renderForm({
      ...summaryProps,
      action,
      practitioners: doctors,
      defaultPractitionerId: undefined,
    });
    expect(screen.getByText("Por elegir")).toBeInTheDocument();
    submit();
    expect(
      await screen.findByText("Selecciona un profesional antes de guardar."),
    ).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Profesional"), {
      target: { value: "otro" },
    });
    submit();
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect((action.mock.calls[0][1] as FormData).get("practitionerId")).toBe(
      "otro",
    );
  });

  it("enseña el error de un dato que no se edita", async () => {
    const message = "Ese profesional ya tiene una cita que se solapa";
    renderForm({
      ...summaryProps,
      action: vi
        .fn()
        .mockResolvedValue({ fieldErrors: { practitionerId: message } }),
    });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });
});
