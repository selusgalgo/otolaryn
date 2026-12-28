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
// La lista del ordenador (la del móvil lleva los mismos enlaces).
const list = () => screen.getAllByRole("list").at(-1)!;

describe("menú de Configuración", () => {
  it("cada sección es un enlace a su página y se marca la abierta", () => {
    open("/settings/schedule");
    const links = within(list()).getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/settings");
    const current = links.filter((l) => l.getAttribute("aria-current"));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute("href", "/settings/schedule");
    expect(current[0]).toHaveTextContent("Horarios y ausencias");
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
