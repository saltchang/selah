import type { Result } from "./result";

export interface Passkey {
  readonly id: string;
  /** The name that the member gave it. */
  readonly name: string;
  readonly createdAt: string;
  /** Null before the first sign-in with it. */
  readonly lastUsedAt: string | null;
}

/**
 * The passkeys of the signed-in member. Every call fails with `notFound` when the server has no domain that a passkey
 * can belong to.
 */
export interface PasskeyGateway {
  readonly list: () => Promise<Result<readonly Passkey[]>>;
  /**
   * Asks the device for a new passkey and registers it under the name. Null in the Tauri App, whose webview cannot
   * create passkeys.
   */
  readonly register: ((name: string) => Promise<Result<null>>) | null;
  /** Fails with `alreadyExists` when the member has no other way to sign in. */
  readonly remove: (id: string) => Promise<Result<null>>;
}
