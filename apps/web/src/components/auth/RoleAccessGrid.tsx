"use client";

import { useState } from "react";
import { en } from "@/messages/en";
import {
  BarbellIcon,
  BellIcon,
  CrownIcon,
  ShieldCheckIcon,
  UserIcon,
} from "./AuthIcons";

const ROLE_ICON_MAP = {
  owner: CrownIcon,
  admin: ShieldCheckIcon,
  receptionist: BellIcon,
  trainer: BarbellIcon,
  member: UserIcon,
} as const;

export function RoleAccessGrid() {
  const [selectedRole, setSelectedRole] = useState<string | null>(null);

  return (
    <div className="mt-6 w-full max-w-[440px]">
      <p className="text-center text-xs font-medium text-slate-500">
        {en.auth.signIn.roleAccessHeading}
      </p>

      <div
        role="group"
        aria-label={en.auth.signIn.roleAccessHeading}
        className="mt-3 grid grid-cols-5 gap-1.5 sm:gap-2.5"
      >
        {en.auth.signIn.roles.map((role) => {
          const Icon = ROLE_ICON_MAP[role.code];
          const isSelected = selectedRole === role.code;
          return (
            <button
              key={role.code}
              type="button"
              aria-pressed={isSelected}
              onClick={() =>
                setSelectedRole((prev) =>
                  prev === role.code ? null : role.code,
                )
              }
              className={`group flex min-h-[44px] flex-col items-center justify-start rounded-xl border px-1 py-2 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d63ed] ${
                isSelected
                  ? "border-[#1d63ed]/40 bg-blue-50/90 shadow-xs"
                  : "border-transparent bg-transparent hover:border-slate-200 hover:bg-white/80"
              }`}
            >
              <span
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition ${
                  isSelected
                    ? "bg-[#1d63ed] text-white"
                    : "bg-blue-100/75 text-[#1d63ed] group-hover:bg-blue-100"
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span
                className={`mt-1.5 max-w-full truncate text-[11px] font-medium sm:text-xs ${
                  isSelected ? "text-[#1d63ed]" : "text-slate-600"
                }`}
              >
                {role.label}
              </span>
            </button>
          );
        })}
      </div>

      {selectedRole ? (
        <p className="mt-2 text-center text-[11px] text-slate-500">
          {en.auth.signIn.roleSelectionHint}
        </p>
      ) : null}
    </div>
  );
}
