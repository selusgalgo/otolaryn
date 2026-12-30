import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeCard, TintIcon } from "./home-card";
import { HomeFigures, type HomeFigure } from "./home-figures";
import { QuickLinks } from "./quick-links";
import { SpotlightCard } from "./spotlight-card";

const Icon = ({ className }: { className?: string }) => (
  <svg data-testid="icono" className={className} />
);
const figure = (key: string, extra: Partial<HomeFigure> = {}): HomeFigure => ({
  key,
  label: `Etiqueta ${key}`,
  value: 3,
  tint: "blue",
  icon: Icon,
  ...extra,
});

describe("las cifras de Inicio", () => {
  it("cada una con su etiqueta, su número y su frase, en ese orden", () => {
    render(
      <HomeFigures
        figures={[
          figure("hoy", {
            label: "Citas de hoy",
            value: 18,
            hint: "5 atendidas",
          }),
          figure("sala", { label: "En sala de espera", value: 0, tint: "sky" }),
        ]}
      />,
    );
    const [today, waiting] = within(
      screen.getByRole("list", { name: "Resumen de hoy" }),
    ).getAllByRole("listitem");
    expect(today).toHaveTextContent(/^Citas de hoy185 atendidas$/);
    expect(today).toHaveAttribute("data-tint", "blue");
    // Un cero también es un dato: se pinta.
    expect(waiting).toHaveTextContent(/^En sala de espera0$/);
    expect(waiting).toHaveAttribute("data-tint", "sky");
    expect(within(today).getByText("18")).toHaveClass(
      "text-figure",
      "tabular-nums",
    );
  });

  it("con una sola no se pinta la fila", () => {
    const { container } = render(<HomeFigures figures={[figure("una")]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("la tarjeta destacada", () => {
  it("es una región con su título y un solo botón de 44 px", () => {
    render(
      <SpotlightCard
        id="destacado"
        icon={Icon}
        title="2 novedades de WhatsApp sin revisar"
        detail="Reservas, cambios y cancelaciones"
        href="/appointments/whatsapp"
        action="Ver novedades"
      />,
    );
    const card = screen.getByRole("region", {
      name: "2 novedades de WhatsApp sin revisar",
    });
    expect(card).toHaveClass("bg-nav", "text-nav-foreground");
    const links = within(card).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("Ver novedades");
    expect(links[0]).toHaveAttribute("href", "/appointments/whatsapp");
    expect(links[0]).toHaveClass("h-11");
    expect(screen.getByTestId("icono").parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

describe("accesos rápidos", () => {
  it("cada fila entera es el enlace, con el mismo nombre y un icono decorativo", () => {
    render(<QuickLinks />);
    const rows = within(
      screen.getByRole("list", { name: "Accesos rápidos" }),
    ).getAllByRole("listitem");
    expect(
      rows.map((row) => {
        const link = within(row).getByRole("link");
        // Dentro del enlace van el icono, el texto y la flecha.
        expect(link.querySelector("[data-slot=tint-icon]")).toHaveAttribute(
          "aria-hidden",
          "true",
        );
        expect(link).toHaveClass("min-h-14", "focus-visible:ring-2");
        return [link.textContent?.trim(), link.getAttribute("href")];
      }),
    ).toEqual([
      ["Apuntar una ausencia", "/settings/schedule#practitioner-schedules"],
      ["Cambiar el horario de la clínica", "/settings/schedule#clinic-hours"],
      ["Ver el cuadrante de profesionales", "/appointments/roster"],
      ["Añadir un usuario", "/users"],
    ]);
  });
});

describe("las tarjetas de Inicio", () => {
  it("llevan más aire y esquinas más redondas que las del resto", () => {
    render(<HomeCard data-testid="tarjeta" className="scroll-mt-4" />);
    expect(screen.getByTestId("tarjeta")).toHaveClass(
      "rounded-2xl",
      "[--card-spacing:--spacing(5)]",
      "scroll-mt-4",
    );
    expect(screen.getByTestId("tarjeta")).not.toHaveClass(
      "[--card-spacing:--spacing(4)]",
    );
  });

  it("el icono de una fila va en un cuadrado de 40 px con su tinte", () => {
    render(<TintIcon icon={Icon} tint="lilac" />);
    expect(screen.getByTestId("icono").parentElement).toHaveClass(
      "size-10",
      "rounded-lg",
      "bg-tint-lilac",
      "text-tint-lilac-ink",
    );
  });
});
