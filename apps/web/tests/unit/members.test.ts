import { describe, expect, it } from "vitest";
import {
    formatPhoneDisplay,
    isValidPhoneNumber,
    normalizePhoneInput,
} from "@/lib/format/phone";
import {
    buildCreateMemberPayload,
    formatEtbString,
    normalizePositiveMoneyString,
    validateFirstPayment,
    validateMemberDetails,
} from "@/lib/members/registration";

describe("phone formatting helpers", () => {
    it("normalizes Ethiopian local 09 and 07 numbers to +251", () => {
        expect(normalizePhoneInput("0911 23 45 67")).toBe("+251911234567");
        expect(normalizePhoneInput("0712-345-678")).toBe("+251712345678");
        expect(normalizePhoneInput("+251 (911) 234-567")).toBe("+251911234567");
    });

    it("validates E.164 and rejects invalid phone numbers", () => {
        expect(isValidPhoneNumber("0911 23 45 67")).toBe(true);
        expect(isValidPhoneNumber("+251911234567")).toBe(true);
        expect(isValidPhoneNumber("12345")).toBe(false);
        expect(isValidPhoneNumber("0811234567")).toBe(false);
    });

    it("formats Ethiopian phone numbers cleanly for display", () => {
        expect(formatPhoneDisplay("+251911234567")).toBe("+251 911 234 567");
        expect(formatPhoneDisplay(null)).toBe("—");
    });
});

describe("member registration validation and money strings", () => {
    it("validates required fields and past date of birth", () => {
        const errors = validateMemberDetails(
            {
                fullName: "A",
                phone: "bad",
                email: "not-an-email",
                preferredLanguage: "en",
                gender: "",
                dateOfBirth: "2026-12-20",
                address: "",
                emergencyContactName: "",
                emergencyContactPhone: "123",
                registeredOn: "2026-12-19",
            },
            "2026-12-19",
        );

        expect(errors.fullName).toBeDefined();
        expect(errors.phone).toBeDefined();
        expect(errors.email).toBeDefined();
        expect(errors.dateOfBirth).toBeDefined();
        expect(errors.emergencyContactPhone).toBeDefined();
    });

    it("builds normalized payload omitting blank optional fields", () => {
        const payload = buildCreateMemberPayload({
            fullName: "  Abebe Kebede  ",
            phone: "0911 23 45 67",
            email: "  ",
            preferredLanguage: "en",
            gender: "male",
            dateOfBirth: "1995-05-10",
            address: "",
            emergencyContactName: "",
            emergencyContactPhone: "",
            registeredOn: "2026-12-19",
        });

        expect(payload).toEqual({
            fullName: "Abebe Kebede",
            phone: "+251911234567",
            preferredLanguage: "en",
            gender: "male",
            dateOfBirth: "1995-05-10",
            registeredOn: "2026-12-19",
        });
    });

    it("validates and formats ETB money strings without floating point math", () => {
        expect(normalizePositiveMoneyString("1,500")).toBe("1500.00");
        expect(normalizePositiveMoneyString("1500.5")).toBe("1500.50");
        expect(normalizePositiveMoneyString("0")).toBeNull();
        expect(normalizePositiveMoneyString("-10")).toBeNull();
        expect(formatEtbString("1500.00")).toBe("1,500.00 ETB");
        expect(validateFirstPayment({ method: "cash", amount: "0" }).amount).toBeDefined();
        expect(validateFirstPayment({ method: "cash", amount: "1500" }).amount).toBeUndefined();
    });
});