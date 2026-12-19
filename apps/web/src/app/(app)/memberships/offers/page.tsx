import { OffersClient } from "@/components/memberships/OffersClient";
import { requireAuthSession } from "@/lib/auth/session";

export default async function SpecialOffersPage() {
    const session = await requireAuthSession("/login");
    return (
        <OffersClient
            canManagePlans={session.permissions.includes("plans.manage")}
        />
    );
}