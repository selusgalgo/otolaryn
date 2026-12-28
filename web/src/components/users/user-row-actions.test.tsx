import { fireEvent, render, screen } from "@testing-library/react";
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

const renderActions = (
  scheduleHref?: string,
  props: Partial<React.ComponentProps<typeof UserRowActions>> = {},
) =>
  render(
    <UserRowActions
      user={user}
      updateAction={vi.fn()}
      resetPasswordAction={vi.fn()}
      scheduleHref={scheduleHref}
      {...props}
    />,
  );

const openMenu = () =>
  fireEvent.keyDown(
    screen.getByRole("button", { name: "Más acciones para Dra. Ana Pérez" }),
    { key: "Enter" },
  );

describe("acciones de un usuario", () => {
  it("a la vista solo «Editar», con texto; el resto, en el menú", () => {
    renderActions("/users/u1/schedule", {
      deleteAction: vi.fn(),
      setActiveAction: vi.fn(),
    });
    expect(
      screen.getByRole("button", { name: "Editar a Dra. Ana Pérez" }),
    ).toHaveTextContent("Editar");
    expect(screen.getAllByRole("button")).toHaveLength(2);
    openMenu();
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "Horario y ausencias de Dra. Ana Pérez",
      "Desactivar a Dra. Ana Pérez",
      "Eliminar a Dra. Ana Pérez",
    ]);
  });

  it("restablecer la verificación en dos pasos, solo a otro que la tenga activada", () => {
    const label = "Restablecer la verificación en dos pasos de Dra. Ana Pérez";
    const active = { ...user, twoFactorEnabled: true };
    const props = { deleteAction: vi.fn(), resetTwoFactorAction: vi.fn() };
    const { unmount } = renderActions(undefined, { ...props, user: active });
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: label }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/ha perdido el móvil/);
    unmount();

    const other = renderActions(undefined, props);
    openMenu();
    expect(screen.queryByRole("menuitem", { name: label })).toBeNull();
    other.unmount();

    renderActions("/users/u1/schedule", {
      ...props,
      user: active,
      isSelf: true,
    });
    openMenu();
    expect(screen.queryByRole("menuitem", { name: label })).toBeNull();
  });

  it("enlaza a su horario y ausencias si pasa consulta", () => {
    renderActions("/users/u1/schedule");
    openMenu();
    expect(
      screen.getByRole("menuitem", {
        name: "Horario y ausencias de Dra. Ana Pérez",
      }),
    ).toHaveAttribute("href", "/users/u1/schedule");
  });

  it("sin horario que editar no ofrece el enlace", () => {
    renderActions();
    expect(
      screen.queryByRole("button", { name: /Más acciones/ }),
    ).not.toBeInTheDocument();
  });
});
