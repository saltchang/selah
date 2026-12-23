export type AppErrorKind =
  | "alreadyExists"
  | "catalogNumberTaken"
  | "conflict"
  | "forbidden"
  | "invalid"
  | "notFound"
  | "rateLimited"
  | "sessionRevoked"
  | "storageFailed"
  | "unauthenticated"
  | "unavailable"
  | "unexpected";

export interface AppError {
  readonly kind: AppErrorKind;
  readonly requestId?: string;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AppError };
