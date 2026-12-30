import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SetupItem, SetupState } from "@/lib/types";
import { SetupCard, SetupMiniCard } from "./setup-card";

vi.mock("@/lib/actions/users", () => ({ startPracticingAction: vi.fn() }));
vi.mock("@/lib/actions/settings", () => ({ setSetupReviewAction: vi.fn() }));

const item = (
  key: string,
  done: boolean,
  extra: Partial<SetupItem> = {},
): SetupItem => ({
  key,
  label: `Paso ${key}`,
  href: `/settings/${key}`,
  required: true,
  done,
  ...extra,
});
const state = (
  items: SetupItem[],
  status: SetupState["assistant"]["status"] = null,
): SetupState => ({
  showOnDashboard: true,
  assistant: { status, confirmedSteps: [] },
  milestones: [
    {
      key: "agenda",
      title: "",
      optional: false,
      status: "in_progress",
      items,
    },
  ],
});

describe("La configuración en Inicio", () => {
  const partial = [
    item("clinic-hours", true),
    item("pdf", false, { hint: "Falta: dirección." }),
    item("privacy-notice", false),
    item("holidays", false, { required: false }),
  ];

  it("dice cuánto lleva y cuál es el paso siguiente, con su botón", () => {
    render(<SetupCard setup={state(partial)} canStartPracticing={false} />);
    expect(screen.getByText("33 %")).toBeInTheDocument();
    expect(screen.getByText("Faltan 2 pasos de 3")).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "Configuración completada" }),
    ).toHaveAttribute("aria-valuenow", "33");
    expect(screen.getByText("Falta: dirección.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Completar los datos" }),
    ).toHaveAttribute("href", "/settings/pdf");
  });

  // Pedido el 30/12/2026: lo que ya está hecho se lee en verde, no en el azul
  // de la marca.
  it("la barra de lo completado es verde, en la tarjeta y en la pequeña", () => {
    const { unmount } = render(
      <SetupCard setup={state(partial)} canStartPracticing={false} />,
    );
    const bar = () =>
      screen.getByRole("progressbar", { name: "Configuración completada" });
    expect(bar()).toHaveAttribute("data-tone", "success");
    expect(bar().firstElementChild).toHaveClass("bg-success");
    // El porcentaje, en el color de texto de la web, no en azul.
    expect(screen.getByText("33 %")).toHaveClass("text-foreground");
    expect(screen.getByText("33 %")).not.toHaveClass("text-primary");
    unmount();
    render(<SetupMiniCard setup={state(partial)} />);
    expect(bar()).toHaveAttribute("data-tone", "success");
  });

  it("los pasos se despliegan, con lo que falta enlazado y sin lo recomendado", () => {
    render(<SetupCard setup={state(partial)} canStartPracticing={false} />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Ver los 3 pasos" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    const steps = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(steps.map((li) => li.textContent)).toEqual([
      "Hecho: Paso clinic-hours",
      "Falta: Paso pdf",
      "Falta: Paso privacy-notice",
    ]);
    expect(within(steps[0]).queryByRole("link")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ocultar los pasos" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("si dejó el asistente a medias, sigue en él", () => {
    render(
      <SetupCard setup={state(partial, "later")} canStartPracticing={false} />,
    );
    expect(
      screen.getByRole("link", { name: "Completar los datos" }),
    ).toHaveAttribute("href", "/setup?step=clinic");
  });

  it("lo que se marca a mano y «Yo paso consulta» se resuelven aquí", () => {
    const { rerender } = render(
      <SetupCard
        setup={state([item("insurers", false, { manual: true })])}
        canStartPracticing
      />,
    );
    expect(
      screen.getByRole("button", { name: /^Marcar como revisadas/ }),
    ).toBeInTheDocument();
    rerender(
      <SetupCard
        setup={state([item("practitioner", false)])}
        canStartPracticing
      />,
    );
    expect(
      screen.getByRole("button", { name: "Yo paso consulta" }),
    ).toBeInTheDocument();
  });

  it("al 100 % desaparece, aunque falte lo recomendado", () => {
    const done = state([
      item("clinic-hours", true),
      item("holidays", false, { required: false }),
    ]);
    const { container } = render(
      <>
        <SetupCard setup={done} canStartPracticing={false} />
        <SetupMiniCard setup={done} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
