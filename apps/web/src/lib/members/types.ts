export type MemberGender = "male" | "female" | "other";
export type MemberManualStatus = "none" | "suspended" | "frozen" | "inactive";
export type MemberComputedStatus =
    | "active"
    | "expired"
    | "suspended"
    | "frozen"
    | "inactive";
export type AccountStatus = "active" | "disabled";
export type MemberSortBy =
    | "createdAt"
    | "registeredOn"
    | "fullName"
    | "membershipCode";

export interface MemberSummary {
    id: string;
    userId: string;
    membershipCode: string;
    fullName: string;
    phone: string;
    email: string | null;
    photoUrl: string | null;
    preferredLanguage: string;
    accountStatus: AccountStatus;
    activatedAt: string | null;
    lastLoginAt: string | null;
    gender: MemberGender | null;
    dateOfBirth: string | null;
    address: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    registeredOn: string;
    manualStatus: MemberManualStatus;
    manualStatusReason: string | null;
    manualStatusChangedAt: string | null;
    computedStatus: MemberComputedStatus | null;
    currentMembershipId: string | null;
    membershipEndDate: string | null;
    neverHadMembership: boolean | null;
    createdAt: string;
    updatedAt: string;
}

export interface MemberAttendanceStats {
    totalVisits: number;
    visitsThisWeek: number;
    visitsThisMonth: number;
    lastVisit: string | null;
    avgVisitsPerWeek: number | string | null;
}

export interface MemberCurrentTrainer {
    trainerId: string;
    since: string | null;
}

export interface MemberDetail extends MemberSummary {
    attendanceStats: MemberAttendanceStats | null;
    currentTrainer: MemberCurrentTrainer | null;
}

export interface MemberDetailResponse {
    member: MemberDetail;
}

export interface MemberResponse {
    member: MemberSummary;
}

export interface MemberPagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface PaginatedMembersData {
    items: MemberSummary[];
    pagination: MemberPagination;
}

export interface MemberHistoryMembership {
    id: string;
    plan_id: string;
    plan_name: string;
    duration_days: number;
    price_charged: string;
    start_date: string;
    end_date: string;
    cancelled_at: string | null;
    cancel_reason: string | null;
    created_at: string;
}

export interface MemberHistoryTrainerAssignment {
    id: string;
    trainerId: string;
    trainerName: string;
    startDate: string;
    endDate: string | null;
    reason: string | null;
}

export interface MemberHistoryAttendance {
    id: string;
    local_date: string;
    checked_in_at: string;
    checked_out_at: string | null;
    check_in_method: string;
    auto_closed: boolean;
}

export interface MemberHistoryResponse {
    history: {
        memberId: string;
        membershipCode: string;
        memberships: MemberHistoryMembership[];
        trainerAssignments: MemberHistoryTrainerAssignment[];
        recentAttendance: MemberHistoryAttendance[];
    };
}

export interface MemberNoteAuthor {
    id: string;
    fullName: string;
}

export interface MemberNote {
    id: string;
    body: string;
    isPrivate: boolean;
    createdAt: string;
    author: MemberNoteAuthor;
}

export interface MemberNotesResponse {
    notes: MemberNote[];
}

export interface MemberNoteResponse {
    note: MemberNote;
}

export interface MemberBalanceLine {
    price_charged: string;
    prepaid_amount: string;
    collected: string;
    awaiting_verification: string;
    outstanding: string;
    not_yet_paid: string;
    overpaid: string;
}

export interface MemberBalanceMembership {
    id: string;
    member_id: string;
    plan_id: string;
    plan_name: string;
    duration_days: number;
    price_charged: string;
    prepaid_amount: string;
    start_date: string;
    end_date: string;
    status: "cancelled" | "frozen" | "upcoming" | "active" | "expired";
    days_left: number;
    renewed_from_id: string | null;
    cancelled_at: string | null;
    cancel_reason: string | null;
    balance: MemberBalanceLine;
}

export interface MemberBalanceResponse {
    memberships: MemberBalanceMembership[];
    total_outstanding: string;
    total_awaiting_verification: string;
}