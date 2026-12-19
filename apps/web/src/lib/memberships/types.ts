export type PlanLang = "en" | "am" | "om";
export type PlanTranslationLang = "am" | "om";
export type PlanSortBy = "createdAt" | "name" | "price" | "durationDays";

export type MembershipStatus =
    | "active"
    | "upcoming"
    | "expired"
    | "frozen"
    | "cancelled";
export type MembershipSortBy = "startDate" | "endDate" | "createdAt";

export interface PlanRecord {
    id: string;
    name: string;
    durationDays: number;
    price: string;
    description: string | null;
    benefits: string[] | null;
    isActive: boolean;
    createdAt?: string;
    updatedAt?: string;
}

export interface PlanPagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface PaginatedPlansData {
    items: PlanRecord[];
    pagination: PlanPagination;
}

export interface PlanResponse {
    plan: PlanRecord;
}

export interface SpecialOfferRecord {
    id: string;
    planId: string | null;
    planName?: string | null;
    name: string;
    discountPercent: string | number | null;
    discountAmount: string | number | null;
    startsOn: string;
    endsOn: string;
    isActive: boolean;
    createdAt?: string;
}

export interface PaginatedOffersData {
    items: SpecialOfferRecord[];
    pagination: PlanPagination;
}

export interface SpecialOfferResponse {
    offer: SpecialOfferRecord;
}

export interface MembershipFreezeRecord {
    id: string;
    freezeStart?: string;
    freeze_start?: string;
    freezeEnd?: string | null;
    freeze_end?: string | null;
    reason?: string | null;
    createdAt?: string;
    created_at?: string;
}

export interface MembershipEventRecord {
    id: string;
    eventType?: string;
    event_type?: string;
    reason?: string | null;
    actorName?: string | null;
    actor?: { id?: string; fullName?: string; full_name?: string } | null;
    createdAt?: string;
    created_at?: string;
    meta?: Record<string, unknown> | null;
    details?: Record<string, unknown> | null;
}

export interface MembershipBalanceSummary {
    price_charged?: string;
    prepaid_amount?: string;
    collected?: string;
    awaiting_verification?: string;
    outstanding?: string;
    not_yet_paid?: string;
    overpaid?: string;
    priceCharged?: string;
    prepaidAmount?: string;
    awaitingVerification?: string;
    notYetPaid?: string;
}

export interface MembershipRecord {
    id: string;
    memberId: string;
    memberName?: string | null;
    memberFullName?: string | null;
    memberPhone?: string | null;
    membershipCode?: string | null;
    member?: {
        id: string;
        membershipCode?: string;
        fullName?: string;
        phone?: string;
    } | null;
    planId: string;
    planName: string;
    durationDays: number;
    priceCharged: string;
    prepaidAmount?: string;
    discountAmount?: string | null;
    startDate: string;
    endDate: string;
    status: MembershipStatus;
    daysLeft?: number;
    cancelledAt?: string | null;
    cancelReason?: string | null;
    renewedFromId?: string | null;
    createdAt?: string;
    freezes?: MembershipFreezeRecord[];
    events?: MembershipEventRecord[];
    balance?: MembershipBalanceSummary | null;
}

export interface PaginatedMembershipsData {
    items: MembershipRecord[];
    pagination: PlanPagination;
}

export interface MembershipResponse {
    membership: MembershipRecord;
}

export interface ExpiringMembershipItem {
    id: string;
    memberId?: string;
    member_id?: string;
    memberName?: string | null;
    member_name?: string | null;
    fullName?: string | null;
    membershipCode?: string | null;
    membership_code?: string | null;
    phone?: string | null;
    memberPhone?: string | null;
    planName?: string | null;
    plan_name?: string | null;
    endDate?: string;
    end_date?: string;
    daysLeft?: number;
    days_left?: number;
    status?: string;
}

export interface ExpiringMembershipsResponse {
    expiring: ExpiringMembershipItem[];
}