/**
 * Pure permission-code helpers safe for both Server Components and Client Components.
 */
export interface PermissionSubject {
  permissions: readonly string[];
}

export function hasPermissionCode(
  subject: PermissionSubject,
  permissionCode: string,
): boolean {
  return subject.permissions.includes(permissionCode);
}

export function hasAnyPermissionCode(
  subject: PermissionSubject,
  permissionCodes: readonly string[],
): boolean {
  if (permissionCodes.length === 0) {
    return true;
  }
  return permissionCodes.some((code) => subject.permissions.includes(code));
}

export function hasAllPermissionCodes(
  subject: PermissionSubject,
  permissionCodes: readonly string[],
): boolean {
  return permissionCodes.every((code) => subject.permissions.includes(code));
}
