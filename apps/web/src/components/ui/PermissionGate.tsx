import type { ReactNode } from "react";
import {
  hasAllPermissionCodes,
  hasAnyPermissionCode,
} from "@/lib/auth/permissions";

export interface PermissionGateProps {
  permissions: readonly string[];
  requires: string | readonly string[];
  mode?: "any" | "all";
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Conditionally renders UI controls based strictly on granted permission codes.
 * Note: Server routes enforce final authorization (`403 FORBIDDEN`).
 */
export function PermissionGate({
  permissions,
  requires,
  mode = "any",
  fallback = null,
  children,
}: PermissionGateProps) {
  const requiredList =
    typeof requires === "string" ? [requires] : [...requires];

  if (requiredList.length === 0) {
    return <>{children}</>;
  }

  const subject = { permissions };
  const allowed =
    mode === "all"
      ? hasAllPermissionCodes(subject, requiredList)
      : hasAnyPermissionCode(subject, requiredList);

  return <>{allowed ? children : fallback}</>;
}
