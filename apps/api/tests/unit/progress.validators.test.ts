import { describe, it, expect } from "vitest";
import {
  createAssessmentSchema,
  createMeasurementSchema,
  strengthProgressQuerySchema,
} from "@/validators/progress";

describe("Progress & Assessments validators", () => {
  it("validates valid body measurements and rejects empty or out-of-range measurements", () => {
    const valid = createMeasurementSchema.parse({
      measured_on: "2026-12-01",
      weight_kg: 74.5,
      height_cm: 178.5,
      body_fat_pct: 16.2,
      notes: "Morning fasted check",
    });
    expect(valid.weight_kg).toBe(74.5);

    // At least one measurement required (measurement_not_empty)
    expect(() =>
      createMeasurementSchema.parse({
        measured_on: "2026-12-01",
        notes: "Notes only",
      })
    ).toThrow(/at least one body measurement/i);

    // Zero or negative measurements rejected
    expect(() =>
      createMeasurementSchema.parse({ weight_kg: 0 })
    ).toThrow(/greater than 0/i);
    expect(() =>
      createMeasurementSchema.parse({ waist_cm: -10 })
    ).toThrow(/greater than 0/i);

    // Precision/scale upper bounds
    expect(() =>
      createMeasurementSchema.parse({ weight_kg: 1000 })
    ).toThrow(/numeric\(5,2\)/i);
    expect(() =>
      createMeasurementSchema.parse({ height_cm: 10000 })
    ).toThrow(/numeric\(5,1\)/i);

    // body_fat_pct between 2 and 70
    expect(() =>
      createMeasurementSchema.parse({ body_fat_pct: 1.9 })
    ).toThrow(/between 2 and 70/i);
    expect(() =>
      createMeasurementSchema.parse({ body_fat_pct: 70.1 })
    ).toThrow(/between 2 and 70/i);

    // Invalid calendar date rejected
    expect(() =>
      createMeasurementSchema.parse({
        measured_on: "2026-02-30",
        weight_kg: 70,
      })
    ).toThrow(/valid YYYY-MM-DD/i);
  });

  it("validates fitness assessment payloads and optional trainer_id", () => {
    const valid = createAssessmentSchema.parse({
      assessed_on: "2026-12-01",
      summary: "Good squat depth and thoracic mobility.",
      goals: "Increase squat 5RM by 10 kg in 8 weeks.",
      trainer_id: 2,
    });
    expect(valid.trainer_id).toBe(2);

    expect(() =>
      createAssessmentSchema.parse({
        summary: "   ",
      })
    ).toThrow(/summary is required/i);

    expect(() =>
      createAssessmentSchema.parse({
        summary: "Valid summary",
        trainer_id: 0,
      })
    ).toThrow();

    expect(() =>
      createAssessmentSchema.parse({
        summary: "Valid summary",
        assessed_on: "2026-04-31",
      })
    ).toThrow(/valid YYYY-MM-DD/i);
  });

  it("validates strength progress query parameters and date ordering", () => {
    const valid = strengthProgressQuerySchema.parse({
      exercise_id: "3",
      from: "2026-10-01",
      to: "2026-12-01",
    });
    expect(valid.exercise_id).toBe(3);
    expect(valid.from).toBe("2026-10-01");

    // Missing or invalid exercise_id rejected
    expect(() => strengthProgressQuerySchema.parse({})).toThrow();
    expect(() =>
      strengthProgressQuerySchema.parse({ exercise_id: "0" })
    ).toThrow();

    // to < from rejected
    expect(() =>
      strengthProgressQuerySchema.parse({
        exercise_id: "1",
        from: "2026-12-01",
        to: "2026-11-01",
      })
    ).toThrow(/to date/i);
  });
});
