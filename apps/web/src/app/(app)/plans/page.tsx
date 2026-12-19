import { redirect } from "next/navigation";
import { requireAuthSession } from "@/lib/auth/session";

export default async function PlansRedirectPage() {
  const session = await requireAuthSession("/login");
  if (session.permissions.includes("plans.manage")) {
    redirect("/memberships/plans");
  }
  redirect("/memberships/offers");
}