// shortcut: only the kinds the music work list meets; add NotFound, Forbidden and Conflict with the first use case that returns them.
export type AppErrorKind = "invalid" | "unavailable" | "unexpected";

export interface AppError {
  readonly kind: AppErrorKind;
  readonly requestId?: string;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AppError };
