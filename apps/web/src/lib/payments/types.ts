export type PaymentType =
    | "membership"
    | "personal_training"
    | "product_sale"
    | "other";
export type PaymentMethod = "cash" | "bank_transfer" | "telebirr" | "online";
export type PaymentStatus = "pending" | "verified" | "voided";
export type PaymentSortBy = "paidAt" | "createdAt" | "amount" | "receiptNo";

export interface PaymentActorRef {
    id: string;
    fullName: string;
}

export interface PaymentAttachment {
    id: string;
    fileUrl: string;
    mimeType: string;
    createdAt: string;
}

export interface PaymentRefund {
    id: string;
    amount: string;
    reason: string;
    approvedBy: PaymentActorRef;
    createdAt: string;
}

export interface PaymentRecord {
    id: string;
    receiptNo: string;
    memberId: string | null;
    memberName: string | null;
    membershipCode: string | null;
    membershipId: string | null;
    planName: string | null;
    trainerId: string | null;
    trainerName: string | null;
    paymentType: PaymentType;
    method: PaymentMethod;
    status: PaymentStatus;
    amount: string;
    refundedAmount: string;
    refundableAmount: string;
    currency: string;
    paidAt: string;
    referenceNo: string | null;
    note: string | null;
    recordedBy: PaymentActorRef;
    verifiedBy: PaymentActorRef | null;
    verifiedAt: string | null;
    voidedBy: PaymentActorRef | null;
    voidedAt: string | null;
    voidReason: string | null;
    attachments: PaymentAttachment[];
    refunds: PaymentRefund[];
    createdAt: string;
}

export interface PaymentPagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface PaginatedPaymentsData {
    items: PaymentRecord[];
    pagination: PaymentPagination;
}

export interface PaymentResponse {
    payment: PaymentRecord;
}

export interface RefundResponse {
    refund: {
        id: string;
        paymentId: string;
        receiptNo: string;
        amount: string;
        currency: string;
        reason: string;
        approvedBy: PaymentActorRef;
        createdAt: string;
    };
}

export interface UploadedFileMeta {
    id: string;
    purpose: string;
    mime_type: string;
    size_bytes: number;
    created_at: string;
}

export interface SignedFileUrlResponse {
    url: string;
    expires_at: string;
}