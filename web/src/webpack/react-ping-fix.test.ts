import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fixPing } from "./react-ping-fix.mjs";

// El React que Next mete en el navegador.
const source = readFileSync(
  path.resolve(
    "node_modules/next/dist/compiled/react-dom/cjs/react-dom-client.production.js",
  ),
  "utf8",
);

const pingSuspendedRoot = (code: string) =>
  code.slice(
    code.indexOf("function pingSuspendedRoot("),
    code.indexOf("function retryTimedOutBoundary("),
  );

describe("fixPing", () => {
  it("apunta el aviso que llega mientras React pinta, para que «Guardando…» no se quede colgado", () => {
    // Pintando (executionContext & 2) y esperando datos (salida 4): el aviso
    // tiene que quedar apuntado, no perderse.
    const pinged = new Function(
      `var workInProgressRoot = {}, root = workInProgressRoot, executionContext = 2,
        workInProgressRootRenderLanes = 128, workInProgressRootExitStatus = 4,
        workInProgressRootPingedLanes = 0, globalMostRecentFallbackTime = 0,
        workInProgressSuspendedRetryLanes = 0,
        now = Date.now, prepareFreshStack = function () {}, ensureRootIsScheduled = function () {};
      root.pingCache = null; root.pingedLanes = 0; root.suspendedLanes = 0; root.warmLanes = 0;
      ${pingSuspendedRoot(fixPing(source))}
      pingSuspendedRoot(root, {}, 128);
      return workInProgressRootPingedLanes;`,
    )();
    expect(pinged).toBe(128);
  });

  it("no toca nada más", () => {
    const fixed = fixPing(source);
    expect(fixed.replace(pingSuspendedRoot(fixed), "")).toBe(
      source.replace(pingSuspendedRoot(source), ""),
    );
    expect(fixPing(fixed)).toBe(fixed);
  });

  it("para la construcción si React ha cambiado y no sabe si hace falta", () => {
    expect(() => fixPing("function pingSuspendedRoot() {}")).toThrow(
      /react-ping-fix/,
    );
  });
});
