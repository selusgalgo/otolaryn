import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppointmentForm } from "./appointment-form";

const getDefaultDuration = vi.fn();
const getNextFreeSlots = vi.fn();
vi.mock("@/lib/actions/appointments", () => ({
  getAppointmentDefaultDurationAction: (...args: unknown[]) =>
    getDefaultDuration(...args),
  getNextFreeSlotsAction: (...args: unknown[]) => getNextFreeSlots(...args),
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
});

describe("AppointmentForm con los próximos horarios libres", () => {
  it("propone los 5 siguientes y rellena fecha y hora al elegir uno", async () => {
    getNextFreeSlots.mockResolvedValue(["2030-01-08T08:00:00.000Z"]);
    renderForm();

    expect(screen.getByText("Próximos horarios libres")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /09:00/ }));

    expect(getNextFreeSlots).toHaveBeenCalledWith("2030-01-07", 5, "doc", 30);
    expect(screen.getByLabelText("Fecha")).toHaveValue("2030-01-08");
    expect(screen.getByLabelText("Hora")).toHaveValue("09:00");
  });

  it("vuelve a pedirlos con la duración de la clínica", async () => {
    getDefaultDuration.mockResolvedValue(20);
    renderForm();

    await waitFor(() =>
      expect(getNextFreeSlots).toHaveBeenLastCalledWith(
        "2030-01-07",
        5,
        "doc",
        20,
      ),
    );
  });

  it("pide elegir antes un profesional y no consulta nada hasta entonces", () => {
    renderForm({ defaultPractitionerId: undefined });

    expect(
      screen.getByText(
        "Selecciona un profesional para ver sus horarios libres.",
      ),
    ).toBeInTheDocument();
    expect(getNextFreeSlots).not.toHaveBeenCalled();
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
