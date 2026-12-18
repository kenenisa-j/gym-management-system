import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { requireAuthSession } from "@/lib/auth/session";

export default async function AuthenticatedAppLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const session = await requireAuthSession("/login");

  return <AppShell user={session.user}>{children}</AppShell>;
}
