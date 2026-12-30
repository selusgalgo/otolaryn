import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Los estilos tienen un solo sitio: los colores, sombras y degradados se
// definen en app/globals.css (como variables o como estilos con nombre) y los
// componentes los usan por su nombre. Aquí se vigila que nadie los escriba a
// mano en un componente.
const SRC = join(__dirname, "..");

// Donde escribirlo a mano es la única forma, y por qué.
const ALLOWED = new Set([
  // La pantalla de error global sustituye a toda la aplicación, hoja de
  // estilos incluida: solo puede llevar estilos en línea.
  "app/global-error.tsx",
  // La tinta de la firma y el fondo de una imagen convertida se dibujan en un
  // lienzo y acaban en un documento: no deben cambiar con el tema.
  "components/ui/signature-pad.tsx",
  "lib/attachments.ts",
]);

const RULES: { what: string; pattern: RegExp }[] = [
  // "#0022b0", '#fff'… pero no anclas como "#borradores".
  {
    what: "color hexadecimal",
    pattern: /["'`[]#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})["'`\]]/,
  },
  { what: "color rgb() o hsl()", pattern: /\b(?:rgba?|hsla?|oklch)\(/ },
  // «bg-teal-50», «text-red-600»… Los colores de la casa tienen nombre
  // (primary, success, tint-sky…).
  {
    what: "color de la paleta de Tailwind",
    pattern:
      /\b(?:bg|text|border|ring|fill|stroke|from|via|to|divide|outline|decoration|accent|caret|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/,
  },
  { what: "sombra a medida", pattern: /\bshadow-\[/ },
  { what: "degradado a medida", pattern: /-gradient\(/ },
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });
}

function offenders(): string[] {
  const found: string[] = [];
  for (const file of files(SRC)) {
    const name = file.slice(SRC.length + 1);
    if (ALLOWED.has(name)) continue;
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        // Los comentarios pueden nombrar un color para explicarlo.
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        for (const { what, pattern } of RULES) {
          if (pattern.test(line)) found.push(`${name}:${i + 1} ${what}`);
        }
      });
  }
  return found;
}

describe("estilos en su sitio", () => {
  it(
    "ningún componente escribe a mano colores, sombras ni degradados",
    { timeout: 30_000 },
    () => {
      expect(offenders()).toEqual([]);
    },
  );

  it("las excepciones siguen existiendo: si un archivo se va, sale de la lista", () => {
    const all = new Set(files(SRC).map((f) => f.slice(SRC.length + 1)));
    expect([...ALLOWED].filter((name) => !all.has(name))).toEqual([]);
  });
});
