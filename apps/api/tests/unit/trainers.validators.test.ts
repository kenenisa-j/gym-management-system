import { describe, it, expect } from "vitest";
import {
  assignTrainerSchema,
  createTrainerSchema,
  reassignTrainerSchema,
  updateTrainerSchema,
} from "@/validators/trainers";

describe("Trainers validators", () => {
  it("validates createTrainerSchema and updateTrainerSchema", () => {
    const valid = createTrainerSchema.parse({
      userId: "10",
      specialization: "Strength & Hypertrophy",
    });
    expect(valid.isActive).toBe(true);

    expect(() => updateTrainerSchema.parse({})).toThrow(/at least one field/i);
  });

  it("validates assignTrainerSchema date ordering and reassignTrainerSchema reason", () => {
    expect(() =>
      assignTrainerSchema.parse({
        memberId: "1",
        trainerId: "2",
        startDate: "2026-05-10",
        endDate: "2026-05-01",
      })
    ).toThrow(/endDate/i);

    expect(() =>
      reassignTrainerSchema.parse({
        memberId: "1",
        newTrainerId: "3",
        reason: " ",
      })
    ).toThrow();
  });
});
