export type AppErrorKind =
  | "alreadyExists"
  /** The member or the browser ended the passkey prompt. */
  | "cancelled"
  | "catalogNumberTaken"
  | "conflict"
  | "forbidden"
  | "invalid"
  /** The change leaves an administrator or editor without MFA. */
  | "lastMfa"
  /** An administrator or editor has no MFA, and can only set it up. */
  | "mfaRequired"
  | "notFound"
  /** An administrator or editor without TOTP can sign in only with their passkey. */
  | "passkeyRequired"
  | "rateLimited"
  /** The member signed in more than 15 minutes ago and did not verify their identity again. */
  | "reauthenticationRequired"
  | "sessionRevoked"
  | "storageFailed"
  | "unauthenticated"
  | "unavailable"
  | "unexpected"
  /** The browser has no passkeys. */
  | "unsupported"
  /** The browser opened selah at an address that its passkeys do not belong to. */
  | "wrongAddress";

export interface AppError {
  readonly kind: AppErrorKind;
  readonly requestId?: string;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AppError };
