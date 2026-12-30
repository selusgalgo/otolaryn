import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Escala de 4px: márgenes, rellenos, gaps y radios van en múltiplos de 4px.
const SRC = join(__dirname, "..");
const SPACING =
  /(?<![\w-])(?:[\w-]+:)*-?(?:p[xytblrse]?|m[xytblrse]?|gap(?:-[xy])?|space-[xy])-([^\s"'`]+)/g;
const ROUNDED = /(?<![\w-])(?:[\w-]+:)*rounded(?:-[a-z]{1,2})?-\[([^\]]+)\]/g;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });
}

// Pasos de Tailwind (1 = 4px) o valores en px/rem, siempre múltiplos de 4px.
function offScale(v: string): boolean {
  if (v === "px") return true;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v) % 1 !== 0;
  const arbitrary = /^\[(.+)\]$/.exec(v);
  if (!arbitrary) return false;
  return arbitraryOff(arbitrary[1]);
}

function arbitraryOff(inner: string): boolean {
  if (inner.startsWith("env(")) return false;
  const m = /^(-?[\d.]+)(px|rem)$/.exec(inner);
  if (!m) return false;
  return (Number(m[1]) * (m[2] === "rem" ? 16 : 1)) % 4 !== 0;
}

function offenders(): string[] {
  const found: string[] = [];
  for (const file of files(SRC)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        const where = `${file.slice(SRC.length + 1)}:${i + 1}`;
        for (const m of line.matchAll(SPACING)) {
          if (offScale(m[1])) found.push(`${where} ${m[0]}`);
        }
        for (const m of line.matchAll(ROUNDED)) {
          if (arbitraryOff(m[1])) found.push(`${where} ${m[0]}`);
        }
      });
  }
  return found;
}

describe("escala de 4px", () => {
  it(
    "márgenes, rellenos y gaps sin pasos fraccionarios ni px sueltos",
    // Lee todos los archivos: con el disco ocupado pasaba de 5 s.
    { timeout: 30_000 },
    () => {
      expect(offenders()).toEqual([]);
    },
  );

  it("los radios de globals.css son múltiplos de 4px", () => {
    const css = readFileSync(join(SRC, "app/globals.css"), "utf8");
    const base = /--radius:\s*([\d.]+)rem;/.exec(css);
    expect(base, "--radius en rem").not.toBeNull();
    const radius = Number(base![1]) * 16;
    const tokens = [...css.matchAll(/--radius-([\w]+):\s*([^;]+);/g)];
    expect(tokens.length).toBeGreaterThan(0);
    for (const [, name, expr] of tokens) {
      const px = /^(\d+)px$/.exec(expr.trim());
      const calc = /^calc\(var\(--radius\)\s*([+-])\s*(\d+)px\)$/.exec(
        expr.trim(),
      );
      let value: number;
      if (px) value = Number(px[1]);
      else if (calc)
        value = radius + (calc[1] === "-" ? -1 : 1) * Number(calc[2]);
      else if (expr.trim() === "var(--radius)") value = radius;
      else value = NaN;
      expect(value % 4, `--radius-${name}: ${expr}`).toBe(0);
    }
  });
});
