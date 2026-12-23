import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

// Un componente de cliente no puede arrastrar, ni de forma indirecta, código
// que solo funciona en el servidor (next/headers, server-only): `next build`
// falla, aunque vitest no lo note. Las acciones ("use server") sí se pueden
// importar: Next las sustituye por llamadas al servidor. Los `import type` se
// borran al compilar y no cuentan.
const SRC = join(__dirname, "..");
const SERVER_ONLY = new Set(["next/headers", "server-only"]);
const DIRECTIVE = (name: string) =>
  new RegExp(
    String.raw`^(?:\s*\/\/[^\n]*\n|\s*\/\*[\s\S]*?\*\/)*\s*["']use ${name}["']`,
  );
const USE_CLIENT = DIRECTIVE("client");
const USE_SERVER = DIRECTIVE("server");
// Sólo cabeceras de import/export: identificadores, llaves, comas y `* as`,
// para no saltar de una sentencia a otra.
const FROM =
  /^\s*(?:import|export)\s+(type\s+)?([\w$*\s{},]*?)\s*from\s+["']([^"']+)["']/gm;
const BARE = /^\s*import\s+["']([^"']+)["']/gm;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });
}

function typeOnly(clause: string): boolean {
  const named = /^\{([\s\S]*)\}$/.exec(clause.trim());
  if (!named) return false;
  const specifiers = named[1]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    specifiers.length > 0 && specifiers.every((s) => s.startsWith("type "))
  );
}

function valueImports(source: string): string[] {
  const found: string[] = [];
  for (const m of source.matchAll(FROM)) {
    if (m[1] || typeOnly(m[2])) continue;
    found.push(m[3]);
  }
  for (const m of source.matchAll(BARE)) found.push(m[1]);
  return found;
}

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? join(SRC, spec.slice(2))
    : spec.startsWith(".")
      ? join(dirname(from), spec)
      : null;
  if (!base) return null;
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function offenders(): string[] {
  const found: string[] = [];
  const name = (path: string) => path.slice(SRC.length + 1);
  for (const entry of files(SRC)) {
    if (!USE_CLIENT.test(readFileSync(entry, "utf8"))) continue;
    const seen = new Set<string>();
    const walk = (file: string, chain: string[]) => {
      if (seen.has(file)) return;
      seen.add(file);
      const source = readFileSync(file, "utf8");
      if (file !== entry && USE_SERVER.test(source)) return;
      for (const spec of valueImports(source)) {
        if (SERVER_ONLY.has(spec)) {
          found.push([...chain, spec].join(" → "));
          continue;
        }
        const target = resolve(file, spec);
        if (target) walk(target, [...chain, name(target)]);
      }
    };
    walk(entry, [name(entry)]);
  }
  return found;
}

describe("componentes de cliente", () => {
  it("no importan código que solo funciona en el servidor", () => {
    expect(offenders()).toEqual([]);
  });
});
