export type CheckInMethod = "qr" | "manual";

export type CheckInResult =
    | "success"
    | "expired"
    | "frozen"
    | "suspended"
    | "inactive"
    | "already_checked_in"
    | "already_checked_out"
    | "invalid_qr";

export interface AttendanceRecord {
    id: string;
    memberId?: string;
    member_id?: string;
    memberName?: string | null;
    memberFullName?: string | null;
    membershipCode?: string | null;
    member?: {
        id?: string;
        fullName?: string;
        membershipCode?: string;
    } | null;
    localDate?: string;
    local_date?: string;
    checkedInAt?: string;
    checked_in_at?: string;
    checkedOutAt?: string | null;
    checked_out_at?: string | null;
    method?: CheckInMethod;
    checkInMethod?: CheckInMethod;
    check_in_method?: CheckInMethod;
    autoClosed?: boolean;
    auto_closed?: boolean;
    override?: boolean;
    overrideReason?: string | null;
    override_reason?: string | null;
}

export interface AttendancePagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface PaginatedAttendanceData {
    items: AttendanceRecord[];
    pagination: AttendancePagination;
}

export interface TodayAttendanceResponse {
    checkins: AttendanceRecord[];
}

export interface CheckinAttemptRecord {
    id: string;
    member_id?: string | null;
    member_name?: string | null;
    membership_code?: string | null;
    member?: {
        id?: string;
        full_name?: string;
        membership_code?: string;
    } | null;
    result: CheckInResult;
    method?: string | null;
    reason?: string | null;
    override_used?: boolean;
    override_reason?: string | null;
    attempted_at?: string;
    created_at?: string;
}

export interface PaginatedAttemptsData {
    items: CheckinAttemptRecord[];
    pagination: AttendancePagination;
}

export interface BusyHoursEntry {
    weekday: number;
    hour: number;
    avgCheckins: number;
}

export interface GymBusyResponse {
    busy: {
        now: {
            insideNow: number;
            capacity: number;
            pctFull: number;
            level: "quiet" | "moderate" | "busy" | string;
        };
        byHour: BusyHoursEntry[];
    };
}

export interface ActiveQrResponse {
    id: string;
    is_active: boolean;
    created_at: string;
    qr_url: string;
}

export interface RotateQrResponse {
    qr: {
        qrTokenId: string;
        rawToken: string;
    };
}