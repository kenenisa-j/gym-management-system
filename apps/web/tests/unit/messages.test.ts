import { describe, expect, it } from "vitest";
import { en } from "@/messages/en";

describe("en messages", () => {
  it("provides application metadata and starter homepage copy", () => {
    expect(en.app.name).toBe("Gym Management System");
    expect(en.app.description.length).toBeGreaterThan(0);
    expect(en.home.title).toBe("Gym Management System");
    expect(en.home.subtitle.length).toBeGreaterThan(0);
  });
});
