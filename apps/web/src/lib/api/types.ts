export interface AuthRole {
  code: string;
  name: string;
}

export interface AuthMemberSummary {
  id: string;
  membershipCode: string;
}

export interface AuthUser {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  photoUrl: string | null;
  preferredLanguage: string;
  status: string;
  activatedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  role: AuthRole;
  permissions: string[];
  member: AuthMemberSummary | null;
}

export interface LoginRequestPayload {
  identifier: string;
  password: string;
  deviceInfo?: string | null;
  rememberMe?: boolean;
}

export interface BackendLoginResponseData {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface BackendRefreshResponseData {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface BackendMeResponseData {
  user: AuthUser;
}

export interface BackendLogoutResponseData {
  loggedOut: boolean;
}

export interface PasswordResetRequestPayload {
  identifier: string;
  channel?: "sms" | "email";
}

export interface PasswordResetRequestData {
  sent: boolean;
  debugCode?: string;
}

export interface PasswordResetConfirmPayload {
  identifier: string;
  code: string;
  newPassword: string;
}

export interface PasswordResetConfirmData {
  reset: boolean;
}

export interface ApiFieldErrorDetail {
  field?: string;
  message?: string;
  code?: string;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  message?: string;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorEnvelope {
  success: false;
  message?: string;
  error?: {
    code?: string;
    details?: ApiFieldErrorDetail[] | Record<string, unknown>;
  };
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;
