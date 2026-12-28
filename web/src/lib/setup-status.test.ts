import { describe, expect, it } from "vitest";
import {
  pendingSetupSteps,
  requiredSetupItems,
  setupActionLabel,
  setupProgress,
} from "./setup-status";
import type { SetupItem, SetupMilestone } from "./types";

describe("pendingSetupSteps", () => {
  it("cuenta lo obligatorio que falta, sin lo recomendado ni los hitos opcionales", () => {
    const item = (required: boolean, done: boolean) => ({
      key: "x",
      label: "x",
      href: "",
      required,
      done,
    });
    const milestones: SetupMilestone[] = [
      {
        key: "consultation",
        title: "",
        optional: false,
        status: "in_progress",
        items: [item(true, false), item(true, true), item(false, false)],
      },
      {
        key: "whatsapp",
        title: "",
        optional: true,
        status: "pending",
        items: [item(true, false)],
      },
    ];
    expect(pendingSetupSteps(milestones)).toBe(1);
  });
});

describe("el porcentaje de la configuración", () => {
  const item = (key: string, done: boolean, required = true): SetupItem => ({
    key,
    label: key,
    href: "",
    required,
    done,
  });
  const milestones = (done: boolean): SetupMilestone[] => [
    {
      key: "agenda",
      title: "",
      optional: false,
      status: "done",
      items: [item("clinic-hours", true), item("holidays", false, false)],
    },
    {
      key: "consultation",
      title: "",
      optional: false,
      status: "in_progress",
      items: [
        item("pdf", true),
        item("pdf-extra", false, false),
        item("privacy-notice", done),
      ],
    },
    {
      key: "whatsapp",
      title: "",
      optional: true,
      status: "pending",
      items: [item("whatsapp-connection", false)],
    },
  ];

  it("cuenta solo lo obligatorio, sin lo recomendado ni WhatsApp", () => {
    expect(requiredSetupItems(milestones(false)).map((i) => i.key)).toEqual([
      "clinic-hours",
      "pdf",
      "privacy-notice",
    ]);
    expect(setupProgress(milestones(false))).toMatchObject({
      done: 2,
      total: 3,
      percent: 67,
      next: { key: "privacy-notice" },
    });
  });

  it("llega al 100 % aunque falte lo recomendado", () => {
    expect(setupProgress(milestones(true))).toEqual({
      done: 3,
      total: 3,
      percent: 100,
      next: null,
    });
  });

  it("cada paso tiene un botón que dice qué se hace", () => {
    expect(setupActionLabel(item("privacy-notice", false))).toBe(
      "Escribir la cláusula",
    );
    expect(setupActionLabel(item("algo-nuevo", false))).toBe(
      "Completar este paso",
    );
  });
});
