import { ExpiringMembershipsClient } from "@/components/memberships/ExpiringMembershipsClient";
import { requireAuthSession } from "@/lib/auth/session";

export default async function ExpiringMembershipsPage() {
    const session = await requireAuthSession("/login");
    return (
        <ExpiringMembershipsClient
            canManagePlans={session.permissions.includes("plans.manage")}
        />
    );
}