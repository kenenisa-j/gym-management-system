export const EXPENSE_CATEGORIES = [
    "rent",
    "electricity",
    "water",
    "salaries",
    "equipment_purchase",
    "equipment_maintenance",
    "cleaning",
    "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type FinancePeriodPreset =
    | "today"
    | "thisWeek"
    | "thisMonth"
    | "thisYear"
    | "custom";

export interface ExpenseRecordedBy {
    id: string;
    full_name: string;
}

export interface ExpenseItem {
    id: string;
    category: ExpenseCategory;
    amount: string;
    spent_on: string;
    description: string | null;
    receipt_file_id: string | null;
    recorded_by: ExpenseRecordedBy;
    voided_at: string | null;
    void_reason: string | null;
}

export interface CreateExpensePayload {
    category: ExpenseCategory;
    amount: string;
    spent_on?: string;
    description?: string;
    receipt_file_id?: number | null;
}

export interface UpdateExpensePayload {
    category?: ExpenseCategory;
    amount?: string;
    spent_on?: string;
    description?: string | null;
    receipt_file_id?: number | null;
}

export interface FinanceSummary {
    from: string;
    to: string;
    revenue: string;
    refunds: string;
    expenses: string;
    net_profit: string;
    by_type: Record<string, string>;
    by_method: Record<string, string>;
    pending_amount: string;
    pending_count: number;
}

export interface FinanceMonthlyRow {
    month: string;
    revenue: string;
    refunds: string;
    expenses: string;
    net_profit: string;
}

export interface OutstandingMemberSummary {
    id: string;
    membership_code: string;
    full_name: string;
    phone: string;
    photo_url: string | null;
}

export interface OutstandingBalanceItem {
    membership_id: string;
    member: OutstandingMemberSummary;
    price_charged: string;
    collected: string;
    awaiting_verification: string;
    outstanding: string;
    not_yet_paid: string;
    end_date: string;
}

export interface PaginationMeta {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface PaginatedResult<T> {
    items: T[];
    pagination: PaginationMeta;
}