import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const apiFetch = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

import {
  createClinicalEntryAction,
  finalizeClinicalEntryDraftAction,
  saveClinicalEntryDraftAction,
} from "./clinical-entries";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

function sentVisitDate(): unknown {
  const [, init] = apiFetch.mock.calls[0] as [
    string,
    { body: Record<string, unknown> },
  ];
  return init.body.visitDate;
}

// Como el servidor de producción: con la zona del Mac (Madrid) el fallo
// antiguo no se veía.
const originalTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "UTC";
});
afterAll(() => {
  process.env.TZ = originalTz;
});

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockResolvedValue({ id: "e1" });
});

it("el proceso del test corre en UTC, como el servidor", () => {
  expect(new Date("2026-12-16T22:35").toISOString()).toBe(
    "2026-12-16T22:35:00.000Z",
  );
});

// Las acciones corren en el servidor de la web, que en producción está en
// UTC: «22:35» se enviaba como 22:35Z (23:35 en Madrid).
describe("las acciones envían la hora tecleada en la clínica", () => {
  const fields = {
    chiefComplaint: "Otalgia",
    visitDate: "2026-12-16T22:35",
  };

  it("al crear", async () => {
    await createClinicalEntryAction("p1", {}, form(fields));
    expect(sentVisitDate()).toBe("2026-12-16T21:35:00.000Z");
  });

  it("al firmar un borrador", async () => {
    await finalizeClinicalEntryDraftAction("p1", "e1", {}, form(fields));
    expect(sentVisitDate()).toBe("2026-12-16T21:35:00.000Z");
  });

  it("al autoguardar el borrador", async () => {
    await saveClinicalEntryDraftAction("p1", null, {
      chiefComplaint: "Otalgia",
      examinationFindings: "",
      evolution: "",
      diagnosis: "",
      treatment: "",
      report: "",
      followUpNotes: "",
      referringDoctor: "",
      visitDate: "2026-07-16T22:35",
    });
    expect(sentVisitDate()).toBe("2026-07-16T20:35:00.000Z");
  });
});
