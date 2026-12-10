// shortcut: only the kinds a use case returns; add Forbidden and Conflict with the first use case that returns them.
export type AppErrorKind =
  | "invalid"
  | "notFound"
  | "rateLimited"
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
