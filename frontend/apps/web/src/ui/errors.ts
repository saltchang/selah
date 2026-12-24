import type { AppError, AppErrorKind } from "@selah/core/application/result";

export interface Message {
  readonly id: string;
  readonly message: string;
}

export class LoadError extends Error {
  constructor(readonly appError: AppError) {
    super(appError.kind);
  }
}

/** True when the API says that no member is signed in, so the client shows the sign-in screen. */
export const endsSession = (kind: AppErrorKind | null): boolean =>
  kind === "unauthenticated" || kind === "sessionRevoked";

export const errors: Record<AppErrorKind, Message> = {
  alreadyExists: /*i18n*/ {
    id: "error.alreadyExists",
    message: "selah already has this.",
  },
  cancelled: /*i18n*/ {
    id: "error.cancelled",
    message: "The device did not finish with the passkey. Try again.",
  },
  catalogNumberTaken: /*i18n*/ {
    id: "error.catalogNumberTaken",
    message: "Another version already has this number.",
  },
  conflict: /*i18n*/ {
    id: "error.conflict",
    message:
      "Someone else changed this in the meantime. The page now shows their change. Try again.",
  },
  forbidden: /*i18n*/ {
    id: "error.forbidden",
    message: "Your role does not allow this.",
  },
  invalid: /*i18n*/ {
    id: "error.invalid",
    message: "The request was not valid.",
  },
  lastMfa: /*i18n*/ {
    id: "error.lastMfa",
    message:
      "Administrators and editors need MFA, so selah keeps the last one you have. Set up another one first.",
  },
  mfaRequired: /*i18n*/ {
    id: "error.mfaRequired",
    message: "Set up MFA to continue.",
  },
  notFound: /*i18n*/ {
    id: "error.notFound",
    message: "selah cannot find this.",
  },
  passkeyRequired: /*i18n*/ {
    id: "error.passkeyRequired",
    message:
      "Administrators and editors need MFA, and yours is a passkey. Sign in with your passkey.",
  },
  rateLimited: /*i18n*/ {
    id: "error.rateLimited",
    message: "Too many tries. Try again in 15 minutes.",
  },
  reauthenticationRequired: /*i18n*/ {
    id: "error.reauthenticationRequired",
    message: "Verify that it is you to make this change.",
  },
  sessionRevoked: /*i18n*/ {
    id: "error.sessionRevoked",
    message: "This device was signed out. Sign in again.",
  },
  storageFailed: /*i18n*/ {
    id: "error.storageFailed",
    message: "This device cannot store selah's offline data.",
  },
  unauthenticated: /*i18n*/ {
    id: "error.unauthenticated",
    message: "Sign in to continue.",
  },
  unavailable: /*i18n*/ {
    id: "error.unavailable",
    message: "selah cannot be reached. Check the connection and try again.",
  },
  unexpected: /*i18n*/ {
    id: "error.unexpected",
    message: "Something went wrong on the server.",
  },
  unsupported: /*i18n*/ {
    id: "error.unsupported",
    message: "This browser does not support passkeys. Use a newer browser.",
  },
  wrongAddress: /*i18n*/ {
    id: "error.wrongAddress",
    message:
      "Passkeys work only at the address that the operator set for selah. Open selah there.",
  },
};

export const kindOf = (error: Readonly<Error> | null): AppErrorKind | null =>
  error instanceof LoadError ? error.appError.kind : null;

export const isKind = (
  error: Readonly<Error> | null,
  kind: AppErrorKind,
): boolean => kindOf(error) === kind;

/** Why a query failed. */
export const reasonOf = (error: Readonly<Error>): Message =>
  errors[kindOf(error) ?? "unexpected"];
