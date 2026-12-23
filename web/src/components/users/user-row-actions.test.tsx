import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AppUser } from "@/lib/types";
import { UserRowActions } from "./user-row-actions";

const user = {
  id: "u1",
  email: "ana@example.test",
  firstName: "Ana",
  lastName: "Pérez",
  role: "profesional",
  staffFunction: null,
  honorific: "Dra.",
  active: true,
} as AppUser;

const renderActions = (scheduleHref?: string) =>
  render(
    <UserRowActions
      user={user}
      updateAction={vi.fn()}
      resetPasswordAction={vi.fn()}
      scheduleHref={scheduleHref}
    />,
  );

describe("acciones de un usuario", () => {
  it("enlaza a su horario y ausencias si pasa consulta", () => {
    renderActions("/users/u1/schedule");
    expect(
      screen.getByRole("link", {
        name: "Horario y ausencias de Dra. Ana Pérez",
      }),
    ).toHaveAttribute("href", "/users/u1/schedule");
  });

  it("sin horario que editar no ofrece el enlace", () => {
    renderActions();
    expect(
      screen.queryByRole("link", { name: /Horario y ausencias/ }),
    ).not.toBeInTheDocument();
  });
});
