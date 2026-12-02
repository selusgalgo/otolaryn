import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { MaintenanceState } from "@/lib/maintenance";

const update = vi.fn();
const refresh = vi.fn();
vi.mock("@/lib/actions/maintenance", () => ({
  updateMaintenanceAction: (...args: unknown[]) => update(...args),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { MaintenanceForm } from "./maintenance-form";

const CLINIC = "11111111-1111-4111-8111-111111111111";
const normal: MaintenanceState = {
  revision: 4,
  mode: "normal",
  title: "",
  message: "",
  reason: "",
  tenantIds: [],
  nextUpdateAt: null,
  updatedAt: null,
  updatedBy: null,
};

describe("MaintenanceForm", () => {
  it("asks for confirmation and sends the change with the current revision", async () => {
    update.mockResolvedValue({ state: { ...normal, revision: 5 } });
    const user = userEvent.setup();
    render(
      <MaintenanceForm
        state={normal}
        clinics={[{ id: CLINIC, name: "Clínica Norte" }]}
      />,
    );
    await user.selectOptions(
      screen.getByLabelText("Modo de servicio"),
      "read_only",
    );
    await user.type(screen.getByLabelText("Título visible"), "Revisión");
    await user.type(
      screen.getByLabelText("Aviso a las clínicas"),
      "Volvemos pronto",
    );
    await user.selectOptions(screen.getByLabelText("Clínicas"), "selected");
    await user.click(screen.getByLabelText("Clínica Norte"));
    await user.type(
      screen.getByLabelText("Motivo interno del cambio"),
      "Migración de datos",
    );
    await user.click(screen.getByRole("button", { name: "Revisar y aplicar" }));

    expect(screen.getByText("Solo consulta para Clínica Norte.")).toBeVisible();
    expect(update).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Aplicar cambio" }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        revision: 4,
        mode: "read_only",
        title: "Revisión",
        message: "Volvemos pronto",
        reason: "Migración de datos",
        tenantIds: [CLINIC],
        nextUpdateAt: null,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Estado actualizado",
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("does not open the confirmation without clinics when the scope is limited", async () => {
    const user = userEvent.setup();
    render(
      <MaintenanceForm
        state={normal}
        clinics={[{ id: CLINIC, name: "Clínica Norte" }]}
      />,
    );
    await user.selectOptions(
      screen.getByLabelText("Modo de servicio"),
      "notice",
    );
    await user.type(screen.getByLabelText("Título visible"), "Aviso");
    await user.type(screen.getByLabelText("Aviso a las clínicas"), "Texto");
    await user.selectOptions(screen.getByLabelText("Clínicas"), "selected");
    await user.type(
      screen.getByLabelText("Motivo interno del cambio"),
      "Aviso programado",
    );
    await user.click(screen.getByRole("button", { name: "Revisar y aplicar" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Selecciona al menos una clínica",
    );
    expect(screen.queryByText("Revisar cambio de servicio")).toBeNull();
  });

  it("shows the API error, for example a revision conflict", async () => {
    update.mockResolvedValue({
      error: "El estado de mantenimiento ha cambiado mientras lo editabas.",
    });
    const user = userEvent.setup();
    render(
      <MaintenanceForm
        state={{ ...normal, mode: "notice", title: "A", message: "B" }}
        clinics={null}
      />,
    );
    await user.selectOptions(
      screen.getByLabelText("Modo de servicio"),
      "normal",
    );
    await user.type(
      screen.getByLabelText("Motivo interno del cambio"),
      "Fin del aviso",
    );
    await user.click(
      screen.getByRole("button", { name: "Restablecer servicio" }),
    );
    await user.click(
      screen.getAllByRole("button", { name: "Restablecer servicio" }).at(-1)!,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ha cambiado mientras lo editabas",
    );
  });
});
