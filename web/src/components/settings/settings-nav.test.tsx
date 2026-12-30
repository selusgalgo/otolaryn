import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsNav } from "./settings-nav";
import { SettingsSection } from "./settings-section";
import { legacySettingsHref } from "./settings-sections";

const nav = vi.hoisted(() => ({ pathname: "/settings", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace }),
}));

beforeEach(() => {
  nav.pathname = "/settings";
  nav.replace.mockReset();
});
afterEach(() => window.history.replaceState(null, "", "/"));

function open(url: string) {
  window.history.replaceState(null, "", url);
  nav.pathname = window.location.pathname;
  render(<SettingsNav />);
}
const group = (name: string) => screen.getByRole("list", { name });
const linksOf = (name: string) =>
  within(group(name))
    .getAllByRole("link")
    .map((link) => link.textContent);

describe("menú de Configuración", () => {
  it("cada sección es un enlace a su página y se marca la abierta", () => {
    open("/settings/schedule");
    expect(
      screen
        .getAllByRole("link", { name: "Puesta en marcha" })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/settings", "/settings/setup"]);
    const links = within(group("Clínica")).getAllByRole("link");
    const current = links.filter((l) => l.getAttribute("aria-current"));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute("href", "/settings/schedule");
    expect(current[0]).toHaveTextContent("Horarios y ausencias");
  });

  it("las secciones salen por grupos y la portada, fuera de ellos", () => {
    open("/settings");
    expect(linksOf("Clínica")).toEqual([
      "Perfil de la clínica",
      "Horarios y ausencias",
      "Seguridad",
    ]);
    expect(linksOf("Agenda")).toEqual(["Citas", "WhatsApp"]);
    expect(linksOf("Pacientes")).toEqual([
      "Antecedentes",
      "Compañías de seguros",
      "Consentimientos",
    ]);
  });

  // Revisión de UX (bloque E3): en el móvil era una fila de botones que
  // enseñaba dos de las ocho secciones.
  describe("en el móvil", () => {
    const menu = () => group("Clínica").closest("div.rounded-xl");
    const back = () => screen.queryByRole("link", { name: "Configuración" });

    it("la portada es la lista entera, sin nada a lo que volver", () => {
      open("/settings");
      expect(menu()).not.toHaveClass("max-lg:hidden");
      expect(back()).toBeNull();
    });

    it("cada sección lleva arriba cómo volver, y la lista deja sitio", () => {
      open("/settings/schedule");
      expect(menu()).toHaveClass("max-lg:hidden");
      expect(back()).toHaveAttribute("href", "/settings");
      expect(back()).toHaveClass("lg:hidden");
    });
  });

  it("WhatsApp no sale si la plataforma no lo ha habilitado", () => {
    render(<SettingsNav whatsappEnabled={false} />);
    expect(screen.queryByRole("link", { name: "WhatsApp" })).toBeNull();
  });

  it.each([
    ["#consents", "/settings/consents"],
    ["#clinic-hours", "/settings/schedule#clinic-hours"],
    ["#appointment-types", "/settings/appointments#appointment-types"],
  ])("un enlace antiguo %s lleva a su sección", (hash, target) => {
    open(`/settings${hash}`);
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith(target);
  });

  it("también si se escribe estando ya en Configuración", () => {
    open("/settings");
    window.history.replaceState(null, "", "/settings#security");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    expect(nav.replace).toHaveBeenCalledExactlyOnceWith("/settings/security");
  });

  it("baja al bloque del enlace al pintar la sección", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function () {
      scrolled(this.id);
    };
    window.history.replaceState(null, "", "/settings/schedule#holidays");
    render(
      <SettingsSection id="schedule">
        <div id="clinic-hours" />
        <div id="holidays" />
      </SettingsSection>,
    );
    expect(scrolled).toHaveBeenCalledExactlyOnceWith("holidays");
  });

  it("sin ancla, o con una que no conoce, no mueve de sitio", () => {
    open("/settings#loquesea");
    expect(nav.replace).not.toHaveBeenCalled();
    expect(legacySettingsHref("")).toBeNull();
  });
});
