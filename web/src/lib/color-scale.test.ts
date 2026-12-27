import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Los colores salen de globals.css, no de la paleta de Tailwind suelta en cada
// pantalla: así «correcto», «atención» o «peligro» se ven igual en todas.
const SRC = join(__dirname, "..");
const PALETTE =
  /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border(?:-[trblxy])?|ring|from|via|to|fill|stroke|outline|divide)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}/g;
// El color de quien pasa consulta (iniciales y rol), en un solo sitio.
const ALLOWED = new Set(["lib/roles.ts"]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });
}

type Rgb = [number, number, number];
const css = readFileSync(join(SRC, "app/globals.css"), "utf8");
const root = /:root \{([\s\S]*?)\n\}/.exec(css)![1];

// Resuelve un color de :root: hex, var() y color-mix(in srgb, A n%, B).
function color(expr: string): Rgb {
  const value = expr.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as Rgb;
  }
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref) return token(ref[1]);
  const mix = /^color-mix\(in srgb, (.+?) ([\d.]+)%, (.+)\)$/.exec(value);
  if (!mix) throw new Error(`Color sin resolver: ${value}`);
  const [a, b] = [color(mix[1]), color(mix[3])];
  const share = Number(mix[2]) / 100;
  return a.map((c, i) => c * share + b[i] * (1 - share)) as Rgb;
}
function token(name: string): Rgb {
  const match = new RegExp(`${name}:\\s*([^;]+);`).exec(root);
  if (!match) throw new Error(`Falta ${name} en :root`);
  return color(match[1]);
}
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb
    .map((c) => c / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort(
    (x, y) => y - x,
  );
  return (hi + 0.05) / (lo + 0.05);
}

describe("colores", () => {
  it("no hay colores de la paleta de Tailwind sueltos", () => {
    const found = files(SRC).flatMap((file) => {
      const name = file.slice(SRC.length + 1);
      if (ALLOWED.has(name)) return [];
      return readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) =>
          [...line.matchAll(PALETTE)].map((m) => `${name}:${i + 1} ${m[0]}`),
        );
    });
    expect(found).toEqual([]);
  });

  it.each(["--background", "--surface"])(
    "el borde de los campos llega a 3:1 sobre %s",
    (background) => {
      expect(contrast("--input", background)).toBeGreaterThanOrEqual(3);
    },
  );

  it.each([
    ["--info", "--info-soft"],
    ["--success", "--success-soft"],
    ["--warning", "--warning-soft"],
    ["--destructive", "--destructive-soft"],
    ["--foreground", "--muted"],
    ["--muted-foreground", "--background"],
    ["--muted-foreground", "--surface"],
  ])("%s se lee sobre %s (4,5:1)", (text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });
});
