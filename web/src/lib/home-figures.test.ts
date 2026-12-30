import { describe, expect, it } from "vitest";
import { dayFigures, oldestVisit } from "./home-day";

const NOW = new Date("2030-01-15T10:00:00+01:00");
const cita = (hhmm: string, status: string) => ({
  scheduledAt: `2030-01-15T${hhmm}:00+01:00`,
  status: status as "scheduled",
});
const all = {
  today: [
    cita("09:00", "completed"),
    cita("09:30", "arrived"),
    cita("09:45", "in_consultation"),
    cita("11:30", "scheduled"),
    cita("12:00", "cancelled"),
  ],
  toSign: [
    { visitDate: "2030-01-12T10:00:00Z" },
    { visitDate: "2030-01-09T10:00:00Z" },
  ],
  unread: 2,
  showAgenda: true,
  showDrafts: true,
  clinicWide: false,
  now: NOW,
};

describe("las cifras de Inicio: qué se cuenta", () => {
  it("citas sin las canceladas, quien espera, borradores y WhatsApp, cada una con su frase", () => {
    expect(dayFigures(all)).toEqual([
      { key: "today", label: "Citas de hoy", value: 4, hint: "1 atendida" },
      {
        key: "waiting",
        label: "En sala de espera",
        value: 1,
        hint: "1 en consulta",
      },
      {
        key: "drafts",
        label: "Borradores por firmar",
        value: 2,
        hint: "El más antiguo, del 9 de enero",
      },
      {
        key: "whatsapp",
        label: "WhatsApp sin leer",
        value: 2,
        hint: "Novedades de reservas",
      },
    ]);
  });

  it("sin nadie atendido todavía, dice cuándo es la próxima", () => {
    const [today, waiting] = dayFigures({
      ...all,
      today: [cita("11:30", "scheduled"), cita("09:00", "confirmed")],
    });
    expect(today.hint).toBe("La próxima, a las 11:30");
    expect(waiting).toMatchObject({ value: 0, hint: undefined });
  });

  it("cada perfil ve solo lo suyo: sin agenda, sin borradores o sin WhatsApp", () => {
    const keys = (extra: object) =>
      dayFigures({ ...all, ...extra }).map((figure) => figure.key);
    expect(keys({ showAgenda: false })).toEqual(["drafts", "whatsapp"]);
    expect(keys({ showDrafts: false })).toEqual([
      "today",
      "waiting",
      "whatsapp",
    ]);
    expect(keys({ unread: null })).toEqual(["today", "waiting", "drafts"]);
    // Un cero de WhatsApp sí se enseña: la clínica lo usa y no hay nada.
    expect(dayFigures({ ...all, unread: 0 }).at(-1)).toMatchObject({
      key: "whatsapp",
      value: 0,
    });
  });

  it("en «Toda la clínica» los borradores son los de todos", () => {
    expect(
      dayFigures({ ...all, clinicWide: true }).find((f) => f.key === "drafts")
        ?.label,
    ).toBe("Borradores sin firmar");
    expect(oldestVisit([])).toBeNull();
  });
});
