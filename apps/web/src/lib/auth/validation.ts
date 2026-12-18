import { en } from "@/messages/en";

export interface SignInValidationErrors {
  identifier?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_DIGIT_PATTERN = /^\+?[0-9\s()-]{6,20}$/;

/**
 * Validates the sign-in identifier (either email address or phone number).
 * Trims whitespace before inspection; returns a message key from `en.auth.validation`.
 */
export function validateIdentifier(rawIdentifier: string): string | undefined {
  const value = rawIdentifier.trim();
  if (value.length === 0) {
    return en.auth.validation.identifierRequired;
  }

  if (value.includes("@")) {
    if (!EMAIL_PATTERN.test(value)) {
      return en.auth.validation.emailInvalid;
    }
    return undefined;
  }

  if (value.length < 3) {
    return en.auth.validation.identifierTooShort;
  }

  const digitsOnly = value.replace(/\D/g, "");
  if (!PHONE_DIGIT_PATTERN.test(value) || digitsOnly.length < 7) {
    return en.auth.validation.phoneInvalid;
  }

  return undefined;
}

/**
 * Validates sign-in form inputs on the client and server BFF layer.
 */
export function validateSignInInput(input: {
  identifier: string;
  password: string;
}): SignInValidationErrors {
  const errors: SignInValidationErrors = {};
  const identifierError = validateIdentifier(input.identifier);
  if (identifierError) {
    errors.identifier = identifierError;
  }
  if (input.password.length === 0) {
    errors.password = en.auth.validation.passwordRequired;
  }
  return errors;
}
