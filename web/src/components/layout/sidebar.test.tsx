import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./sidebar";
import type { Me } from "@/lib/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));
const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/patients", () => ({ searchPatientsAction: search }));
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

describe("menú del móvil", () => {
  const bar = () =>
    within(screen.getByRole("navigation", { name: "Principal" }));
  const openMore = () =>
    fireEvent.keyDown(bar().getByRole("button", { name: "Más" }), {
      key: "Enter",
    });

  it("lleva lo de cada día a la vista y el resto en «Más»", () => {
    render(<Sidebar me={me("admin")} />);
    expect(
      bar()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Inicio", "Pacientes", "Agenda"]);
    openMore();
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Usuarios", "Configuración", "Mi cuenta", "Cerrar sesión"]);
  });

  it.each(["recepcion", "profesional"] as const)(
    "%s solo tiene la cuenta en «Más»",
    (role) => {
      render(<Sidebar me={me(role)} />);
      openMore();
      expect(
        screen.getAllByRole("menuitem").map((item) => item.textContent),
      ).toEqual(["Mi cuenta", "Cerrar sesión"]);
    },
  );
});

describe("buscador general", () => {
  const patient = (id: string, lastName: string) => ({
    id,
    firstName: "Prueba",
    lastName,
    documentId: null,
    phone: null,
    phone2: null,
  });
  const shortcut = () =>
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
  const type = (value: string) =>
    fireEvent.change(screen.getByRole("searchbox"), { target: { value } });

  it("se abre con el atajo y con las flechas se elige a quién abrir", async () => {
    search.mockResolvedValue([
      { ...patient("p1", "Uno"), insuranceName: "Aseguradora Uno" },
      patient("p2", "Dos"),
    ]);
    render(<Sidebar me={me("recepcion")} />);
    shortcut();
    type("prueba");
    const first = await screen.findByRole("link", { name: /Prueba Uno/ });
    expect(first).toHaveTextContent("Aseguradora: Aseguradora Uno");
    expect(first).toHaveAttribute("href", "/patients/p1");
    const input = screen.getByRole("searchbox");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(screen.getByRole("link", { name: /Prueba Dos/ })).toHaveFocus();
  });

  it("Intro solo abre la ficha si hay un único resultado", async () => {
    const opened = vi.fn((event: MouseEvent) => event.preventDefault());
    document.addEventListener("click", opened, true);
    search.mockResolvedValue([patient("p1", "Uno"), patient("p2", "Dos")]);
    render(<Sidebar me={me("recepcion")} />);
    shortcut();
    type("prueba");
    await screen.findByRole("link", { name: /Prueba Uno/ });
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(opened).not.toHaveBeenCalled();

    search.mockResolvedValue([patient("p1", "Uno")]);
    type("prueba uno");
    await screen.findByText("1 paciente encontrado");
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(opened).toHaveBeenCalledOnce();
    document.removeEventListener("click", opened, true);
  });

  it("con otro diálogo abierto, el atajo no hace nada", () => {
    render(
      <>
        <div role="dialog">Una cita a medias</div>
        <Sidebar me={me("recepcion")} />
      </>,
    );
    shortcut();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});
