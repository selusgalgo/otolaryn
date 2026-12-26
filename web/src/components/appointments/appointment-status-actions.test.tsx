import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppointmentStatusActions } from "./appointment-status-actions";

const setStatus = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<{ success?: true; error?: string }>>(
    () => Promise.resolve({ success: true }),
  ),
);
vi.mock("@/lib/actions/appointments", () => ({
  setAppointmentStatusAction: (...args: unknown[]) => setStatus(...args),
}));

beforeEach(() => {
  setStatus.mockClear();
});

const labels = () =>
  screen.queryAllByRole("button").map((button) => button.textContent);

describe("cambio de estado de un clic", () => {
  it("una cita pendiente ofrece los cuatro pasos", () => {
    render(<AppointmentStatusActions appointmentId="a1" status="scheduled" />);
    expect(labels()).toEqual([
      "Ha llegado",
      "En consulta",
      "Completada",
      "No presentado",
    ]);
  });

  it("solo avanza: quien ya llegó no puede quedar como no presentado", () => {
    render(<AppointmentStatusActions appointmentId="a1" status="arrived" />);
    expect(labels()).toEqual(["En consulta", "Completada"]);
  });

  it("una cita cerrada no ofrece nada", () => {
    for (const status of ["completed", "cancelled", "no_show"] as const) {
      const { unmount } = render(
        <AppointmentStatusActions appointmentId="a1" status={status} />,
      );
      expect(labels()).toEqual([]);
      unmount();
    }
  });

  it("con un clic guarda el estado y avisa", async () => {
    const onChanged = vi.fn();
    render(
      <AppointmentStatusActions
        appointmentId="a1"
        status="confirmed"
        patientName="Carmen Ruiz"
        onChanged={onChanged}
      />,
    );
    expect(
      screen.getByRole("group", {
        name: "Cambiar el estado de la cita de Carmen Ruiz",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ha llegado" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("arrived"));
    expect(setStatus).toHaveBeenCalledWith("a1", "arrived");
  });

  it("si la API lo rechaza, lo dice y no cambia nada", async () => {
    setStatus.mockImplementationOnce(() =>
      Promise.resolve({ error: "Solo puede modificar sus propias citas" }),
    );
    const onChanged = vi.fn();
    render(
      <AppointmentStatusActions
        appointmentId="a1"
        status="scheduled"
        onChanged={onChanged}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Completada" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Solo puede modificar sus propias citas",
    );
    expect(onChanged).not.toHaveBeenCalled();
  });
});
