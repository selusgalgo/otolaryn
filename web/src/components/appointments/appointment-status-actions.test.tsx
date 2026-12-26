import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppointmentStatusActions } from "./appointment-status-actions";

const setStatus = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<{ success?: true; error?: string }>>(
    () => Promise.resolve({ success: true }),
  ),
);
const undoStatus = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<{ success?: true; error?: string }>>(
    () => Promise.resolve({ success: true }),
  ),
);
vi.mock("@/lib/actions/appointments", () => ({
  setAppointmentStatusAction: (...args: unknown[]) => setStatus(...args),
  undoAppointmentStatusAction: (...args: unknown[]) => undoStatus(...args),
}));
type ToastOptions = { action?: { label: string; onClick: () => void } };
const toast = vi.hoisted(() => ({
  success: vi.fn<(message: string, options?: ToastOptions) => void>(),
  error: vi.fn<(message: string) => void>(),
}));
vi.mock("sonner", () => ({ toast }));

beforeEach(() => {
  setStatus.mockClear();
  undoStatus.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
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

// Parecían etiquetas: un clic cambiaba el estado sin decir nada y sin poder
// volver atrás.
describe("que se vean como acciones y se puedan deshacer", () => {
  it("dice «Marcar como:» delante de los botones", () => {
    render(
      <AppointmentStatusActions
        appointmentId="a1"
        status="scheduled"
        patientName="Carmen Ruiz"
      />,
    );
    expect(
      screen.getByRole("group", {
        name: "Cambiar el estado de la cita de Carmen Ruiz",
      }),
    ).toHaveTextContent(/^Marcar como:/);
  });

  it("mientras guarda, el botón pulsado dice «Guardando...» y los demás esperan", async () => {
    let finish: (value: { success: true }) => void = () => {};
    setStatus.mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    render(<AppointmentStatusActions appointmentId="a1" status="scheduled" />);
    fireEvent.click(screen.getByRole("button", { name: "Ha llegado" }));
    expect(
      await screen.findByRole("button", { name: "Guardando..." }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Completada" })).toBeDisabled();
    finish({ success: true });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Guardando..." }),
      ).not.toBeInTheDocument(),
    );
  });

  it("avisa del cambio y «Deshacer» la devuelve a como estaba", async () => {
    const onChanged = vi.fn();
    render(
      <AppointmentStatusActions
        appointmentId="a1"
        status="confirmed"
        patientName="Carmen Ruiz"
        onChanged={onChanged}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Completada" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [message, options] = toast.success.mock.calls[0];
    expect(message).toBe("Cita de Carmen Ruiz: Completada.");
    expect(options?.action?.label).toBe("Deshacer");

    options?.action?.onClick();
    await waitFor(() =>
      expect(undoStatus).toHaveBeenCalledWith("a1", "confirmed"),
    );
    await waitFor(() =>
      expect(onChanged).toHaveBeenLastCalledWith("confirmed"),
    );
    expect(toast.success).toHaveBeenLastCalledWith(
      "Deshecho: la cita vuelve a estar «Confirmada».",
    );
  });

  it("si no se puede deshacer, lo dice", async () => {
    undoStatus.mockImplementationOnce(() =>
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
    fireEvent.click(screen.getByRole("button", { name: "No presentado" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    toast.success.mock.calls[0][1]?.action?.onClick();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Solo puede modificar sus propias citas",
      ),
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});
