import { describe, it, expect } from "vitest";
import { evaluateSessionTransition } from "@/services/workout-sessions.service";

describe("Workout Sessions service transition rules", () => {
  it("allows creating new sessions and transitioning in_progress sessions", () => {
    expect(evaluateSessionTransition(null, "in_progress")).toBe("create");
    expect(evaluateSessionTransition(null, "completed")).toBe("create");
    expect(evaluateSessionTransition(null, "abandoned")).toBe("create");

    expect(evaluateSessionTransition("in_progress", "in_progress")).toBe("update");
    expect(evaluateSessionTransition("in_progress", "completed")).toBe("update");
    expect(evaluateSessionTransition("in_progress", "abandoned")).toBe("update");
  });

  it("treats identical-status terminal retries as idempotent no-ops and rejects cross-terminal changes", () => {
    expect(evaluateSessionTransition("completed", "completed")).toBe(
      "idempotent_noop"
    );
    expect(evaluateSessionTransition("abandoned", "abandoned")).toBe(
      "idempotent_noop"
    );

    expect(() =>
      evaluateSessionTransition("completed", "in_progress")
    ).toThrow(/cannot transition/i);
    expect(() =>
      evaluateSessionTransition("completed", "abandoned")
    ).toThrow(/cannot transition/i);
    expect(() =>
      evaluateSessionTransition("abandoned", "completed")
    ).toThrow(/cannot transition/i);
    expect(() =>
      evaluateSessionTransition("abandoned", "in_progress")
    ).toThrow(/cannot transition/i);
  });
});
