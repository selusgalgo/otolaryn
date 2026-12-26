import { describe, expect, it } from "vitest";
import { pendingSetupSteps } from "./setup-status";
import type { SetupMilestone } from "./types";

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
