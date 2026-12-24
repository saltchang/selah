import type { EnsureRecent } from "./reauthentication";
import type { Result } from "./result";

export interface TotpStatus {
  readonly enabled: boolean;
  readonly recoveryCodesLeft: number;
}

/** A TOTP secret that the member adds to an authenticator App. It is not enabled before `activate`. */
export interface TotpEnrolment {
  readonly secret: string;
  /** The `otpauth:` URI of the secret, which the QR code holds. */
  readonly uri: string;
}

/** The TOTP of the signed-in member. A `code` is a TOTP code, and after the activation also a recovery code. */
export interface TotpGateway {
  readonly status: () => Promise<Result<TotpStatus>>;
  /**
   * Verifies the member again when needed. Call it before asking for the code of a change, because the code that the
   * member verifies with does not work a second time.
   */
  readonly ensureRecent: EnsureRecent;
  readonly enrol: () => Promise<Result<TotpEnrolment>>;
  /** Enables TOTP and returns the recovery codes, which the server shows only once. */
  readonly activate: (code: string) => Promise<Result<readonly string[]>>;
  readonly deactivate: (code: string) => Promise<Result<null>>;
  /** Returns new recovery codes. The old ones no longer work. */
  readonly regenerateRecoveryCodes: (
    code: string,
  ) => Promise<Result<readonly string[]>>;
}
