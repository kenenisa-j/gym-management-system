import type { CheckInResult } from "@/lib/attendance/types";

export const CHECKIN_RESULT_MESSAGES: Record<CheckInResult, string> = {
    success: "Checked in successfully.",
    expired: "Membership expired. Renew or use an authorized override.",
    frozen: "Membership is currently frozen.",
    suspended: "Member is suspended. Contact management before check-in.",
    inactive: "Member account is inactive.",
    already_checked_in: "Member is already checked in today.",
    already_checked_out: "Member has already checked out today.",
    invalid_qr: "QR code is invalid or has been replaced.",
};

export function mapCheckinResultMessage(result: string): string {
    if (result in CHECKIN_RESULT_MESSAGES) {
        return CHECKIN_RESULT_MESSAGES[result as CheckInResult];
    }
    return result.replaceAll("_", " ");
}

/**
 * Validates manual check-in override rules mirroring `manualCheckInSchema`.
 */
export function validateManualCheckIn(input: {
    memberId: string;
    override: boolean;
    overrideReason?: string;
}): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!input.memberId.trim()) {
        errors.memberId = "Please select a member.";
    }
    if (
        input.override &&
        (!input.overrideReason || input.overrideReason.trim().length < 2)
    ) {
        errors.overrideReason =
            "Override reason is required (at least 2 characters).";
    }
    return errors;
}

/**
 * Computes human-readable stay duration ONLY for real check-outs.
 * Per BR-08, auto-closed or still-open visits return "—".
 */
export function formatStayDuration(params: {
    checkedInAt?: string | null;
    checkedOutAt?: string | null;
    autoClosed?: boolean;
}): string {
    if (params.autoClosed || !params.checkedInAt || !params.checkedOutAt) {
        return "—";
    }
    const startMs = new Date(params.checkedInAt).getTime();
    const endMs = new Date(params.checkedOutAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
        return "—";
    }
    const totalMinutes = Math.floor((endMs - startMs) / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
}

export const WEEKDAY_SHORT_LABELS: readonly string[] = [
    "",
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat",
    "Sun",
];