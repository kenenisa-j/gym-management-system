import { describe, expect, it } from "vitest";
import { validateIdentifier, validateSignInInput } from "@/lib/auth/validation";
import { en } from "@/messages/en";

describe("auth validation", () => {
  it("requires a non-empty identifier and password", () => {
    const errors = validateSignInInput({ identifier: "   ", password: "" });
    expect(errors.identifier).toBe(en.auth.validation.identifierRequired);
    expect(errors.password).toBe(en.auth.validation.passwordRequired);
  });

  it("validates email format when identifier contains @", () => {
    expect(validateIdentifier("owner@gym.local")).toBeUndefined();
    expect(validateIdentifier("not-an-email@")).toBe(
      en.auth.validation.emailInvalid,
    );
    expect(validateIdentifier("owner@invalid")).toBe(
      en.auth.validation.emailInvalid,
    );
  });

  it("accepts valid phone numbers and rejects invalid ones", () => {
    expect(validateIdentifier("+251911223344")).toBeUndefined();
    expect(validateIdentifier("0911223344")).toBeUndefined();
    expect(validateIdentifier("12")).toBe(en.auth.validation.identifierTooShort);
    expect(validateIdentifier("abc12345")).toBe(en.auth.validation.phoneInvalid);
  });

  it("returns no errors for valid credentials", () => {
    const errors = validateSignInInput({
      identifier: " +251911223344 ",
      password: "secret-password",
    });
    expect(errors).toEqual({});
  });
});
