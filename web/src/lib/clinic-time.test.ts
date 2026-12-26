import { describe, expect, it } from "vitest";
import {
  clinicDateTimeInputValue,
  clinicDateTimeLocalToUtcIso,
  clinicLocalToUtcIso,
} from "./clinic-time";

// Hora tecleada en la clínica -> instante guardado. Independiente de la zona
// del proceso: en producción el servidor de la web corre en UTC.
const CASES: [string, string, string][] = [
  ["invierno", "2026-12-16T22:35", "2026-12-16T21:35:00.000Z"],
  ["verano", "2026-07-16T22:35", "2026-07-16T20:35:00.000Z"],
  [
    "a las 23:30 no cambia de día",
    "2026-12-16T23:30",
    "2026-12-16T22:30:00.000Z",
  ],
  ["a las 23:30 en verano", "2026-07-16T23:30", "2026-07-16T21:30:00.000Z"],
  // 29/03/2026: a las 02:00 pasan a ser las 03:00.
  ["antes del cambio a verano", "2026-03-29T01:30", "2026-03-29T00:30:00.000Z"],
  [
    "después del cambio a verano",
    "2026-03-29T03:30",
    "2026-03-29T01:30:00.000Z",
  ],
  // 25/10/2026: a las 03:00 vuelven a ser las 02:00.
  [
    "antes del cambio a invierno",
    "2026-10-25T01:30",
    "2026-10-24T23:30:00.000Z",
  ],
  [
    "después del cambio a invierno",
    "2026-10-25T03:30",
    "2026-10-25T02:30:00.000Z",
  ],
];

describe("hora de la consulta", () => {
  it.each(CASES)("%s: %s se guarda como %s", (_, typed, stored) => {
    expect(clinicDateTimeLocalToUtcIso(typed)).toBe(stored);
    const [date, time] = typed.split("T");
    expect(clinicLocalToUtcIso(date, time)).toBe(stored);
  });

  it.each(CASES)(
    "%s: ver, editar y volver a guardar sin cambios conserva %s",
    (_, typed, stored) => {
      // Lo que «Editar» pone en el campo es lo tecleado…
      expect(clinicDateTimeInputValue(stored)).toBe(typed);
      // …y guardarlo tal cual no mueve la hora.
      expect(
        clinicDateTimeLocalToUtcIso(clinicDateTimeInputValue(stored)),
      ).toBe(stored);
    },
  );

  it("la hora que no existe al empezar el verano queda una hora después", () => {
    expect(clinicDateTimeLocalToUtcIso("2026-03-29T02:30")).toBe(
      "2026-03-29T01:30:00.000Z",
    );
  });

  it("la hora repetida al acabar el verano es la segunda", () => {
    expect(clinicDateTimeLocalToUtcIso("2026-10-25T02:30")).toBe(
      "2026-10-25T01:30:00.000Z",
    );
  });

  it("acepta segundos y rechaza lo que no es una fecha", () => {
    expect(clinicDateTimeLocalToUtcIso("2026-12-16T22:35:00")).toBe(
      "2026-12-16T21:35:00.000Z",
    );
    expect(clinicDateTimeLocalToUtcIso("")).toBeNull();
    expect(clinicDateTimeLocalToUtcIso("2026-02-31T10:00")).toBeNull();
    expect(clinicDateTimeLocalToUtcIso("2026-12-16T24:00")).toBeNull();
    expect(clinicDateTimeLocalToUtcIso("16/12/2026 22:35")).toBeNull();
  });
});
