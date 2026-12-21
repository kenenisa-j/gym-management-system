import { describe, expect, it } from "vitest";
import {
    formatStayDuration,
    mapCheckinResultMessage,
    validateManualCheckIn,
} from "@/lib/attendance/helpers";

describe("attendance helpers", () => {
    it("maps known check-in result codes to clear messages", () => {
        expect(mapCheckinResultMessage("success")).toContain("successfully");
        expect(mapCheckinResultMessage("expired")).toContain("expired");
        expect(mapCheckinResultMessage("frozen")).toContain("frozen");
        expect(mapCheckinResultMessage("invalid_qr")).toContain("invalid");
    });

    it("requires override reason when override is enabled", () => {
        expect(
            validateManualCheckIn({ memberId: "1", override: true, overrideReason: "" })
                .overrideReason,
        ).toBeDefined();
        expect(
            Object.keys(
                validateManualCheckIn({
                    memberId: "1",
                    override: true,
                    overrideReason: "Approved by owner",
                }),
            ),
        ).toHaveLength(0);
    });

    it("omits stay duration for auto-closed or open visits", () => {
        expect(
            formatStayDuration({
                checkedInAt: "2026-12-19T06:00:00Z",
                checkedOutAt: "2026-12-19T07:30:00Z",
                autoClosed: true,
            }),
        ).toBe("—");
        expect(
            formatStayDuration({
                checkedInAt: "2026-12-19T06:00:00Z",
                checkedOutAt: null,
                autoClosed: false,
            }),
        ).toBe("—");
        expect(
            formatStayDuration({
                checkedInAt: "2026-12-19T06:00:00Z",
                checkedOutAt: "2026-12-19T07:35:00Z",
                autoClosed: false,
            }),
        ).toBe("1h 35m");
    });
});