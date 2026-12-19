import { PaymentsClient } from "@/components/payments/PaymentsClient";
import { requireAuthSession } from "@/lib/auth/session";

export default async function SalesPage() {
    const session = await requireAuthSession("/login");
    return (
        <PaymentsClient
            mode="sales"
            canRecord={session.permissions.includes("payments.record")}
            canVerify={session.permissions.includes("payments.verify")}
            canVoid={session.permissions.includes("payments.void")}
            canRefund={session.permissions.includes("payments.refund")}
        />
    );
}