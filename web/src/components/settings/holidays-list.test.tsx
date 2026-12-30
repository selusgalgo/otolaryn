import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HolidaySettings } from "@/lib/types";
import { HolidaysList } from "./holidays-list";
import { chooseInRowMenu } from "@/test/row-menu";

const actions = vi.hoisted(() => ({
  region: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/actions/settings", () => ({
  setHolidayRegionAction: actions.region,
  saveHolidayAction: actions.save,
  deleteHolidayAction: actions.remove,
}));

const settings: HolidaySettings = {
  region: "MD",
  regions: [
    { code: "AN", name: "Andalucía" },
    { code: "MD", name: "Comunidad de Madrid" },
  ],
  officialYears: [2026, 2027],
  holidays: [
    {
      id: "h1",
      date: "2026-12-25",
      name: "Natividad del Señor",
      scope: "national",
    },
    {
      id: "h2",
      date: "2027-05-02",
      name: "Fiesta de la Comunidad de Madrid",
      scope: "regional",
    },
    { id: "h3", date: "2027-05-15", name: "San Isidro", scope: "local" },
  ],
};
const renderList = (s: HolidaySettings = settings) =>
  render(<HolidaysList settings={s} todayKey="2026-12-17" />);
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockReset();
    action.mockResolvedValue({ success: true });
  }
});

describe("festivos", () => {
  const yearBlock = (year: string) =>
    screen.getByText(`Festivos de ${year}`).closest("details")!;

  it("cada año va plegado, con cuántos hay", () => {
    renderList();
    for (const [year, count] of [
      ["2026", 1],
      ["2027", 2],
    ] as const) {
      expect(yearBlock(year).open).toBe(false);
      expect(yearBlock(year)).toHaveTextContent(
        `Festivos de ${year} (${count})`,
      );
    }
  });

  it("los agrupa por año y dice de qué tipo es cada uno", () => {
    renderList();
    const year2026 = yearBlock("2026");
    const year2027 = yearBlock("2027");
    expect(within(year2026).getAllByRole("listitem")).toHaveLength(1);
    expect(year2026).toHaveTextContent("Natividad del Señor");
    expect(year2026).toHaveTextContent("viernes, 25 de diciembre · Nacional");
    const [madrid, isidro] = within(year2027).getAllByRole("listitem");
    expect(madrid).toHaveTextContent("Autonómico");
    expect(isidro).toHaveTextContent("San Isidro");
    expect(isidro).toHaveTextContent("Local");
  });

  it("carga los oficiales de la comunidad elegida, o solo los nacionales", async () => {
    renderList();
    const select = screen.getByLabelText("Comunidad autónoma");
    expect(select).toHaveValue("MD");
    fireEvent.change(select, { target: { value: "" } });
    press("Cargar festivos oficiales");
    await vi.waitFor(() => expect(actions.region).toHaveBeenCalled());
    expect(Object.fromEntries(actions.region.mock.lastCall![1])).toEqual({
      region: "",
    });
  });

  it("añade un festivo local con su día y su nombre", async () => {
    renderList();
    press("Añadir festivo local");
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Día"), {
      target: { value: "2027-09-08" },
    });
    fireEvent.change(within(dialog).getByLabelText("Nombre"), {
      target: { value: "Fiestas patronales" },
    });
    press("Guardar");
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    const [id, , formData] = actions.save.mock.lastCall!;
    expect(id).toBeNull();
    expect(Object.fromEntries(formData)).toEqual({
      date: "2027-09-08",
      name: "Fiestas patronales",
    });
  });

  it("cambia uno ya cargado desde su propio diálogo", async () => {
    renderList();
    press("Editar: Natividad del Señor");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("volverá a ser como dice el BOE");
    expect(within(dialog).getByLabelText("Día")).toHaveValue("2026-12-25");
    fireEvent.change(within(dialog).getByLabelText("Nombre"), {
      target: { value: "Navidad" },
    });
    press("Guardar");
    await vi.waitFor(() => expect(actions.save).toHaveBeenCalled());
    const [id, , formData] = actions.save.mock.lastCall!;
    expect(id).toBe("h1");
    expect(Object.fromEntries(formData)).toEqual({
      date: "2026-12-25",
      name: "Navidad",
    });
  });

  it("pide confirmación antes de eliminar", async () => {
    renderList();
    chooseInRowMenu("San Isidro", "Eliminar: San Isidro");
    expect(actions.remove).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Eliminar",
      }),
    );
    await vi.waitFor(() => expect(actions.remove).toHaveBeenCalledWith("h3"));
  });

  it("sin festivos lo dice", () => {
    renderList({ ...settings, holidays: [] });
    expect(
      screen.getByText("No hay festivos a partir de hoy."),
    ).toBeInTheDocument();
  });
});

describe("diálogo de festivo con cambios sin guardar", () => {
  it("al cerrarlo pregunta antes de perder lo escrito, y sin cambios cierra sin preguntar", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderList();
    press("Añadir festivo local");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(confirm).not.toHaveBeenCalled();

    press("Añadir festivo local");
    const name = within(screen.getByRole("dialog")).getByLabelText("Nombre");
    fireEvent.input(name, { target: { value: "Fiesta del barrio" } });
    fireEvent.change(name, { target: { value: "Fiesta del barrio" } });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(confirm).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    confirm.mockReturnValue(true);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(actions.save).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});
