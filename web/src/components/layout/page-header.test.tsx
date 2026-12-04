import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";

describe("PageHeader", () => {
  it("renders the title as h1 with meta, description and actions", () => {
    render(
      <PageHeader
        title="Pacientes"
        meta="(12 en total)"
        description="Listado"
        actions={<button>Nuevo</button>}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Pacientes" }),
    ).toBeInTheDocument();
    expect(screen.getByText("(12 en total)")).toBeInTheDocument();
    expect(screen.getByText("Listado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo" })).toBeInTheDocument();
  });

  it("renders the back link with its href", () => {
    render(
      <PageHeader
        title="Detalle"
        back={{ href: "/patients/1", label: "Volver a la ficha" }}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Volver a la ficha" }),
    ).toHaveAttribute("href", "/patients/1");
  });

  it("renders no link without the optional props", () => {
    render(<PageHeader title="Solo título" />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });
});
