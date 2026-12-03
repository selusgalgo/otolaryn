import { describe, expect, it } from "vitest";
import { computeBookableRanges } from "./bookable-ranges";

const hm = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
const range = (from: string, to: string) => ({ start: hm(from), end: hm(to) });
const cita = (
  time: string,
  durationMinutes: number,
  status: "scheduled" | "completed" | "cancelled" | "no_show" = "scheduled",
) => ({
  scheduledAt: `2026-11-18T${time}:00+01:00`,
  durationMinutes,
  status,
});
const manana = [{ startTime: "09:00", endTime: "11:00" }];

describe("computeBookableRanges", () => {
  it("corta un día sin citas en tramos de 30 minutos", () => {
    expect(computeBookableRanges(manana, [])).toEqual([
      range("09:00", "09:30"),
      range("09:30", "10:00"),
      range("10:00", "10:30"),
      range("10:30", "11:00"),
    ]);
  });

  it("deja libre el resto de un tramo con una cita a mitad", () => {
    expect(computeBookableRanges(manana, [cita("10:00", 15)])).toEqual([
      range("09:00", "09:30"),
      range("09:30", "10:00"),
      range("10:15", "10:30"),
      range("10:30", "11:00"),
    ]);
  });

  it("calcula el hueco parcial entre dos citas", () => {
    expect(
      computeBookableRanges(manana, [cita("09:00", 20), cita("09:50", 40)]),
    ).toEqual([
      range("09:20", "09:30"),
      range("09:30", "09:50"),
      range("10:30", "11:00"),
    ]);
  });

  it("respeta un horario partido", () => {
    expect(
      computeBookableRanges(
        [
          { startTime: "09:00", endTime: "10:00" },
          { startTime: "16:00", endTime: "17:00" },
        ],
        [cita("09:30", 30)],
      ),
    ).toEqual([
      range("09:00", "09:30"),
      range("16:00", "16:30"),
      range("16:30", "17:00"),
    ]);
  });

  it("ignora las citas canceladas", () => {
    expect(
      computeBookableRanges(
        [{ startTime: "09:00", endTime: "10:00" }],
        [cita("09:00", 60, "cancelled")],
      ),
    ).toEqual([range("09:00", "09:30"), range("09:30", "10:00")]);
  });

  it("descarta los restos de menos de 5 minutos", () => {
    expect(
      computeBookableRanges(
        [{ startTime: "09:00", endTime: "10:00" }],
        [cita("09:00", 27), cita("09:30", 28)],
      ),
    ).toEqual([]);
    expect(
      computeBookableRanges(
        [{ startTime: "09:00", endTime: "10:00" }],
        [cita("09:00", 25), cita("09:30", 25)],
      ),
    ).toEqual([range("09:25", "09:30"), range("09:55", "10:00")]);
  });

  it("devuelve vacío si no hay horario", () => {
    expect(computeBookableRanges([], [cita("09:00", 30)])).toEqual([]);
  });
});
