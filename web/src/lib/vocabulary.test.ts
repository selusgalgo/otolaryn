import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Vocabulario único (fase 3): en la interfaz se dice «consulta» y
// «profesional», y el texto libre de la ficha es el «Resumen clínico». Este
// test recorre los textos visibles del código (cadenas y texto JSX, sin
// comentarios) para que no vuelvan «Doctor», «médico», «entrada» o
// «Historia clínica» como nombre de un bloque.
//
// «historia clínica» en minúscula sigue permitida: es el registro completo
// del paciente («no cuenta en la historia clínica hasta que se firme»).
const BANNED =
  /\b(Doctor|Doctora|Médicos?|médicos?|Historia\s+clínica|[Ee]ntradas?\s+de\s+historia|Sin\s+entradas|Guardar\s+entrada)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

function visibleTexts(source: string): string[] {
  const withoutComments = source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
  return (
    withoutComments.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`|>[^<>{}]*</g) ?? []
  ).filter((text) => !/^["'](@\/|\.\.?\/)/.test(text));
}

describe("vocabulario de la interfaz", () => {
  it("dice «consulta», «profesional» y «Resumen clínico»", () => {
    const offending = sourceFiles("src").flatMap((file) =>
      visibleTexts(readFileSync(file, "utf8"))
        .filter((text) => BANNED.test(text))
        .map((text) => `${file}: ${text.slice(0, 80)}`),
    );
    expect(offending).toEqual([]);
  });
});
