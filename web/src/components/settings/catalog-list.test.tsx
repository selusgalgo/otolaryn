import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AntecedenteTypesForm } from "./antecedente-types-form";
import { InsuranceEntitiesForm } from "./insurance-entities-form";
import type { AntecedenteType, InsuranceEntity } from "@/lib/types";
import { chooseInRowMenu, openRowMenu } from "@/test/row-menu";

const actions = vi.hoisted(() => ({
  createInsuranceEntityAction: vi.fn(),
  updateInsuranceEntityAction: vi.fn(),
  deleteInsuranceEntityAction: vi.fn(),
  mergeInsuranceEntityAction: vi.fn(),
  createAntecedenteTypeAction: vi.fn(),
  updateAntecedenteTypeAction: vi.fn(),
  deleteAntecedenteTypeAction: vi.fn(),
}));
vi.mock("@/lib/actions/settings", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const LONG_NAME =
  "Mutualidad General de Funcionarios Civiles del Estado — Concierto con aseguradora privada";

function insurer(
  id: string,
  name: string,
  inUse: number,
  active = true,
): InsuranceEntity {
  return { id, tenantId: "t", name, active, inUse, createdAt: "" };
}

const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  for (const action of Object.values(actions)) action.mockResolvedValue({});
});

describe("Aseguradoras en Configuración", () => {
  const entities = [
    insurer("muface", LONG_NAME, 12),
    insurer("sanytas", "SANYTAS", 3),
    insurer("sanitas", "Sanitas", 0),
  ];

  it("enseña el nombre entero y cuántas fichas la usan", () => {
    render(<InsuranceEntitiesForm initialEntities={entities} />);
    expect(screen.getByText(LONG_NAME)).toBeInTheDocument();
    expect(screen.getByText("En 12 fichas o consultas")).toBeInTheDocument();
    expect(screen.getByText("Sin usar")).toBeInTheDocument();
  });

  it("una en uso no se elimina, se desactiva tras confirmarlo", async () => {
    render(<InsuranceEntitiesForm initialEntities={entities} />);
    openRowMenu("SANYTAS");
    expect(
      screen.queryByRole("menuitem", { name: "Eliminar: SANYTAS" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Desactivar: SANYTAS" }),
    );
    expect(actions.updateInsuranceEntityAction).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Las fichas que ya la tienen la conservan/),
    ).toBeInTheDocument();
    press("Desactivar");

    await waitFor(() =>
      expect(actions.updateInsuranceEntityAction).toHaveBeenCalledWith(
        "sanytas",
        { active: false },
      ),
    );
  });

  it("una sin usar se elimina solo tras confirmarlo", async () => {
    render(<InsuranceEntitiesForm initialEntities={entities} />);
    chooseInRowMenu("Sanitas", "Eliminar: Sanitas");
    expect(actions.deleteInsuranceEntityAction).not.toHaveBeenCalled();
    press("Eliminar");
    await waitFor(() =>
      expect(actions.deleteInsuranceEntityAction).toHaveBeenCalledWith(
        "sanitas",
      ),
    );
  });

  it("añadir no guarda nada hasta pulsar Guardar, y avisa al cerrar con cambios", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<InsuranceEntitiesForm initialEntities={entities} />);

    press("Añadir aseguradora");
    const name = screen.getByLabelText("Nombre");
    fireEvent.input(name, { target: { value: "DKV" } });
    fireEvent.change(name, { target: { value: "DKV" } });
    await new Promise((resolve) => requestAnimationFrame(resolve));

    fireEvent.keyDown(name, { key: "Escape" });
    expect(confirm).toHaveBeenCalled();
    // Dijo que no: el diálogo sigue abierto con lo escrito.
    expect(screen.getByLabelText("Nombre")).toHaveValue("DKV");
    expect(actions.createInsuranceEntityAction).not.toHaveBeenCalled();

    press("Guardar");
    await waitFor(() =>
      expect(actions.createInsuranceEntityAction).toHaveBeenCalledWith("DKV"),
    );
    await waitFor(() => expect(screen.queryByLabelText("Nombre")).toBeNull());
    confirm.mockRestore();
  });

  it("anuncia el error del servidor al guardar y deja el diálogo abierto", async () => {
    actions.updateInsuranceEntityAction.mockResolvedValue({
      error: "Ya existe una aseguradora con ese nombre",
    });
    render(<InsuranceEntitiesForm initialEntities={entities} />);
    press("Editar: SANYTAS");
    fireEvent.change(screen.getByLabelText("Nombre"), {
      target: { value: "Sanitas" },
    });
    press("Guardar");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ya existe una aseguradora con ese nombre",
    );
    expect(screen.getByLabelText("Nombre")).toBeInTheDocument();
  });

  it("unifica una duplicada en la que se queda", async () => {
    render(<InsuranceEntitiesForm initialEntities={entities} />);
    chooseInRowMenu("SANYTAS", "Unificar: SANYTAS");
    expect(screen.getByText(/En 3 fichas o consultas: pasarán/)).toBeVisible();

    press("Unificar");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Elige qué aseguradora se queda.",
    );
    expect(actions.mergeInsuranceEntityAction).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Se queda"), {
      target: { value: "sanitas" },
    });
    press("Unificar");
    await waitFor(() =>
      expect(actions.mergeInsuranceEntityAction).toHaveBeenCalledWith(
        "sanytas",
        "sanitas",
      ),
    );
  });

  it("una desactivada se puede volver a activar", async () => {
    render(
      <InsuranceEntitiesForm
        initialEntities={[insurer("caser", "Caser", 2, false)]}
      />,
    );
    expect(screen.getByText("Desactivada · En 2 fichas o consultas"));
    chooseInRowMenu("Caser", "Activar: Caser");
    await waitFor(() =>
      expect(actions.updateInsuranceEntityAction).toHaveBeenCalledWith(
        "caser",
        { active: true },
      ),
    );
  });
});

describe("Antecedentes en Configuración", () => {
  const types: AntecedenteType[] = [
    {
      id: "hta",
      tenantId: "t",
      name: "Hipertensión",
      category: "personal",
      active: true,
      displayOrder: 0,
      inUse: 4,
    },
    {
      id: "dm",
      tenantId: "t",
      name: "Diabetes",
      category: "personal",
      active: true,
      displayOrder: 1,
      inUse: 0,
    },
  ];

  it("un antecedente marcado en pacientes se desactiva, no se elimina", () => {
    render(<AntecedenteTypesForm category="personal" initialTypes={types} />);
    expect(screen.getByText("En 4 pacientes")).toBeInTheDocument();
    openRowMenu("Hipertensión");
    expect(
      screen.queryByRole("menuitem", { name: "Eliminar: Hipertensión" }),
    ).toBeNull();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    openRowMenu("Diabetes");
    expect(
      screen.getByRole("menuitem", { name: "Eliminar: Diabetes" }),
    ).toBeInTheDocument();
  });

  // Revisión de UI (bloque D1): una papelera roja por fila, 18 a la vista.
  it("a la vista solo «Editar»; lo que borra, en rojo y dentro del menú", () => {
    render(<AntecedenteTypesForm category="personal" initialTypes={types} />);
    const row = within(screen.getAllByRole("listitem")[1]);
    expect(
      row.getByRole("button", { name: "Editar: Diabetes" }),
    ).toHaveTextContent("Editar");
    expect(
      row.queryByRole("button", { name: /Eliminar|Desactivar/ }),
    ).toBeNull();
    openRowMenu("Diabetes");
    const remove = screen.getByRole("menuitem", { name: "Eliminar: Diabetes" });
    expect(remove).toHaveTextContent(/^Eliminar$/);
    expect(remove).toHaveClass("text-destructive");
  });

  it("al cerrar un diálogo abierto desde el menú, el foco vuelve al menú", async () => {
    render(<AntecedenteTypesForm category="personal" initialTypes={types} />);
    const trigger = screen.getByRole("button", {
      name: "Más acciones: Diabetes",
    });
    trigger.focus();
    chooseInRowMenu("Diabetes", "Eliminar: Diabetes");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("al bajar uno intercambia el orden de los dos", async () => {
    render(<AntecedenteTypesForm category="personal" initialTypes={types} />);
    press("Bajar: Hipertensión");
    await waitFor(() =>
      expect(actions.updateAntecedenteTypeAction).toHaveBeenCalledTimes(2),
    );
    expect(actions.updateAntecedenteTypeAction).toHaveBeenCalledWith("hta", {
      displayOrder: 1,
    });
    expect(actions.updateAntecedenteTypeAction).toHaveBeenCalledWith("dm", {
      displayOrder: 0,
    });
  });

  it("añade en su categoría", async () => {
    render(<AntecedenteTypesForm category="familiar" initialTypes={[]} />);
    expect(screen.getByText("Sin antecedentes todavía.")).toBeInTheDocument();
    press("Añadir antecedente");
    fireEvent.change(screen.getByLabelText("Nombre"), {
      target: { value: "Cáncer de colon" },
    });
    press("Guardar");
    await waitFor(() =>
      expect(actions.createAntecedenteTypeAction).toHaveBeenCalledWith(
        "Cáncer de colon",
        "familiar",
      ),
    );
  });
});
