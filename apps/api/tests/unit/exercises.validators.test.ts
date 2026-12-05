import { describe, it, expect } from "vitest";
import {
  createExerciseSchema,
  listExercisesQuerySchema,
  translationLangSchema,
  updateExerciseSchema,
  upsertExerciseTranslationSchema,
  upsertNamedTranslationSchema,
} from "@/validators/exercises";

describe("Exercise Library validators", () => {
  it("applies defaults and parses query filters in listExercisesQuerySchema", () => {
    const defaults = listExercisesQuerySchema.parse({});
    expect(defaults.page).toBe(1);
    expect(defaults.page_size).toBe(25);

    const filtered = listExercisesQuerySchema.parse({
      page: "2",
      page_size: "10",
      q: "  Bench  ",
      muscle_id: "1",
      equipment_id: "2",
      difficulty: "intermediate",
      exercise_type: "strength",
      active: "true",
      lang: "am",
    });
    expect(filtered.page).toBe(2);
    expect(filtered.page_size).toBe(10);
    expect(filtered.q).toBe("Bench");
    expect(filtered.muscle_id).toBe(1);
    expect(filtered.equipment_id).toBe(2);
    expect(filtered.active).toBe(true);
    expect(filtered.lang).toBe("am");

    expect(() =>
      listExercisesQuerySchema.parse({ muscle_id: "40000" })
    ).toThrow();
  });

  it("validates createExerciseSchema, unique secondary muscles, and primary/secondary overlap", () => {
    const valid = createExerciseSchema.parse({
      name: "Barbell Bench Press",
      primary_muscle_id: 1,
      secondary_muscle_ids: [3, 5],
      equipment_id: 1,
      exercise_type: "strength",
      difficulty: "intermediate",
      instructions: "Lower bar to mid-chest and press.",
    });
    expect(valid.is_active).toBe(true);
    expect(valid.secondary_muscle_ids).toEqual([3, 5]);

    // Duplicate secondary muscles rejected
    expect(() =>
      createExerciseSchema.parse({
        name: "Duplicate Sec",
        primary_muscle_id: 1,
        secondary_muscle_ids: [3, 3],
        equipment_id: 1,
      })
    ).toThrow(/duplicates/i);

    // Primary muscle inside secondary_muscle_ids rejected
    expect(() =>
      createExerciseSchema.parse({
        name: "Overlap Muscle",
        primary_muscle_id: 1,
        secondary_muscle_ids: [1, 3],
        equipment_id: 1,
      })
    ).toThrow(/primary_muscle_id/i);

    // Out-of-range SmallInt ID rejected
    expect(() =>
      createExerciseSchema.parse({
        name: "Bad ID",
        primary_muscle_id: 0,
        equipment_id: 1,
      })
    ).toThrow();
  });

  it("rejects empty updates and validates updateExerciseSchema", () => {
    expect(() => updateExerciseSchema.parse({})).toThrow(/at least one field/i);

    expect(() =>
      updateExerciseSchema.parse({
        primary_muscle_id: 2,
        secondary_muscle_ids: [2, 4],
      })
    ).toThrow(/primary_muscle_id/i);

    const validUpdate = updateExerciseSchema.parse({
      difficulty: "advanced",
      is_active: false,
    });
    expect(validUpdate.is_active).toBe(false);
  });

  it("validates translation languages and payloads", () => {
    expect(translationLangSchema.parse("am")).toBe("am");
    expect(translationLangSchema.parse("om")).toBe("om");
    expect(() => translationLangSchema.parse("en")).toThrow();

    const exTr = upsertExerciseTranslationSchema.parse({
      name: "ቤንች ፕሬስ",
      instructions: null,
    });
    expect(exTr.name).toBe("ቤንች ፕሬስ");

    const namedTr = upsertNamedTranslationSchema.parse({ name: "ደረት" });
    expect(namedTr.name).toBe("ደረት");

    expect(() => upsertNamedTranslationSchema.parse({ name: "   " })).toThrow();
  });
});
