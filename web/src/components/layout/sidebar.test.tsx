import { cleanup, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./sidebar";
import type { Me } from "@/lib/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));
vi.mock("@/lib/actions/auth", () => ({ logoutAction: vi.fn() }));

afterEach(cleanup);

function me(role: Me["role"]): Me {
  return {
    firstName: "Laura",
    lastName: "Gomez",
    role,
    agendaAccess: true,
    honorific: "Dra.",
    staffFunction: null,
  };
}

function desktopNav(user: Me) {
  const { container } = render(<Sidebar me={user} />);
  const aside = container.querySelector("aside");
  if (!aside) throw new Error("Sin menú lateral de escritorio");
  return within(aside);
}

describe("Sidebar", () => {
  it("el administrador tiene Configuración en el menú lateral de escritorio", () => {
    const nav = desktopNav(me("admin"));
    expect(nav.getByRole("link", { name: "Configuración" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it.each(["recepcion", "profesional"] as const)(
    "%s no la ve en el menú lateral",
    (role) => {
      const nav = desktopNav(me(role));
      expect(nav.queryByRole("link", { name: "Configuración" })).toBeNull();
    },
  );
});
