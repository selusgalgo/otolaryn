import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RichTextEditor } from "./rich-text-editor";

// Tiptap de verdad (no un editor de mentira): comprueba que el menú
// «Encabezados» produce el HTML h1/h2/h3 que guardan el backend y el PDF.
async function renderEditor(value: string) {
  const onChange = vi.fn<(html: string) => void>();
  render(<RichTextEditor value={value} onChange={onChange} />);
  // Tiptap monta el editor después del primer render (immediatelyRender: false).
  await waitFor(() =>
    expect(document.querySelector(".ProseMirror")).not.toBeNull(),
  );
  return onChange;
}

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  option: string,
) {
  await user.click(screen.getByRole("button", { name: "Encabezados" }));
  await user.click(screen.getByRole("menuitem", { name: option }));
}

describe("RichTextEditor — barra de herramientas", () => {
  it("ya no enseña H1/H2/H3 y sí «Encabezados», con los nombres en cada botón", async () => {
    await renderEditor("<p>Hola</p>");
    for (const sigla of ["H1", "H2", "H3"])
      expect(screen.queryByText(sigla)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Encabezados" }),
    ).toBeInTheDocument();
    for (const name of [
      "Negrita",
      "Cursiva",
      "Lista con viñetas",
      "Lista numerada",
      "Cita",
    ]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute(
        "title",
        name,
      );
    }
  });

  // El resumen clínico vacío preguntaba «¿Descartar los cambios?» al cancelar
  // sin haber escrito nada.
  it.each(["", "Texto antiguo sin formato"])(
    "abrirlo con «%s» no cuenta como un cambio",
    async (value) => {
      const onChange = await renderEditor(value);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it("Título, Subtítulo y Apartado guardan h1, h2 y h3, y Texto normal vuelve a párrafo", async () => {
    const onChange = await renderEditor("<p>Hola</p>");
    const user = userEvent.setup();
    const last = () => onChange.mock.calls.at(-1)?.[0];

    // Tiptap 3 añade un párrafo vacío tras un encabezado final (TrailingNode),
    // igual que ya hacía con los botones H1/H2/H3: lo que importa es el nivel.
    await choose(user, "Título");
    await waitFor(() => expect(last()).toMatch(/^<h1>Hola<\/h1>/));

    await choose(user, "Subtítulo");
    await waitFor(() => expect(last()).toMatch(/^<h2>Hola<\/h2>/));

    await choose(user, "Apartado");
    await waitFor(() => expect(last()).toMatch(/^<h3>Hola<\/h3>/));

    await choose(user, "Texto normal");
    await waitFor(() => expect(last()).toMatch(/^<p>Hola<\/p>/));
  });

  it("el botón Encabezados se resalta mientras el cursor está en un encabezado", async () => {
    await renderEditor("<h2>Ya es subtítulo</h2>");
    const trigger = screen.getByRole("button", { name: "Encabezados" });
    await waitFor(() => expect(trigger.className).toContain("bg-accent"));
  });
});

// Para llegar al texto con el tabulador había que pasar por los seis botones
// de cada barra, y el texto no tenía nombre para un lector de pantalla.
describe("RichTextEditor — teclado y lectores de pantalla", () => {
  it("el texto se anuncia con el nombre de su campo", async () => {
    render(
      <>
        <span id="motivo-label">Motivo de consulta</span>
        <RichTextEditor value="" onChange={vi.fn()} labelledBy="motivo-label" />
      </>,
    );
    expect(
      await screen.findByRole("textbox", { name: "Motivo de consulta" }),
    ).toHaveAttribute("aria-multiline", "true");
  });

  it("con autoFocus el cursor empieza en el texto", async () => {
    render(<RichTextEditor value="<p>Hola</p>" onChange={vi.fn()} autoFocus />);
    await waitFor(() =>
      expect(document.querySelector(".ProseMirror")).toHaveFocus(),
    );
  });

  // jsdom no aplica CSS: se comprueba que la caja lleva el mismo anillo de
  // foco que los demás campos, solo mientras se escribe en el texto.
  it("la caja se marca como los demás campos mientras se escribe en ella", async () => {
    render(<RichTextEditor value="" onChange={vi.fn()} />);
    const text = await screen.findByRole("textbox");
    const box = screen.getByRole("toolbar").parentElement;
    expect(box).toContainElement(text);
    expect(box).toHaveClass(
      "has-[[role=textbox]:focus]:border-ring",
      "has-[[role=textbox]:focus]:ring-3",
      "has-[[role=textbox]:focus]:ring-ring/50",
    );
  });

  // Cada campo enseñaba su barra: cinco iguales en la misma pantalla.
  it("la barra solo se ve en el campo donde se escribe o con su menú abierto", async () => {
    await renderEditor("<p>Hola</p>");
    expect(screen.getByRole("toolbar").parentElement).toHaveClass(
      "group/editor",
    );
    expect(screen.getByRole("toolbar")).toHaveClass(
      "invisible",
      "group-focus-within/editor:visible",
      "has-[[aria-expanded=true]]:visible",
    );
  });

  it("la barra de formato es una sola parada del tabulador y se recorre con las flechas", async () => {
    await renderEditor("<p>Hola</p>");
    const user = userEvent.setup();
    const toolbar = screen.getByRole("toolbar", { name: "Formato del texto" });
    const buttons = within(toolbar).getAllByRole("button");
    expect(buttons).toHaveLength(6);
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);

    // Primero se escribe; un Tab más y se llega a la barra.
    await user.tab();
    expect(document.querySelector(".ProseMirror")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Negrita" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: "Cursiva" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("button", { name: "Cita" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: "Negrita" })).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("button", { name: "Cita" })).toHaveFocus();
    expect(buttons.filter((b) => b.tabIndex === 0)).toEqual([
      screen.getByRole("button", { name: "Cita" }),
    ]);
  });
});
