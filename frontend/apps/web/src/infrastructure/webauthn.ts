import type { AppErrorKind, Result } from "@selah/core/application/result";

/** The JSON of WebAuthn that selah's API sends as `options` and reads as `credential`. */
export type WebauthnJson = Readonly<Record<string, unknown>>;

export interface WebauthnOptions {
  readonly options: WebauthnJson;
}

// https://www.w3.org/TR/webauthn-3/#sctn-create-request-exceptions
const kinds: Partial<Record<string, AppErrorKind>> = {
  AbortError: "cancelled",
  InvalidStateError: "alreadyExists",
  NotAllowedError: "cancelled",
  NotSupportedError: "unsupported",
  SecurityError: "wrongAddress",
};

const failed = (kind: AppErrorKind): Result<never> => ({
  ok: false,
  error: { kind },
});

const isSupported = (): boolean =>
  typeof PublicKeyCredential !== "undefined" &&
  "parseCreationOptionsFromJSON" in PublicKeyCredential;

const answerOf = async (
  prompt: () => Promise<Credential | null>,
): Promise<Result<WebauthnJson>> => {
  if (!isSupported()) return failed("unsupported");
  try {
    const credential = (await prompt()) as PublicKeyCredential | null;
    return credential === null
      ? failed("cancelled")
      : { ok: true, value: { ...credential.toJSON() } };
  } catch (error) {
    return failed(
      (error instanceof DOMException && kinds[error.name]) || "unexpected",
    );
  }
};

/** Asks the device to create a passkey. */
export const createPasskey = (
  options: WebauthnJson,
): Promise<Result<WebauthnJson>> =>
  answerOf(() =>
    navigator.credentials.create({
      publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(
        options as unknown as PublicKeyCredentialCreationOptionsJSON,
      ),
    }),
  );

/** Asks the device for one of the member's passkeys. */
export const askForPasskey = (
  options: WebauthnJson,
): Promise<Result<WebauthnJson>> =>
  answerOf(() =>
    navigator.credentials.get({
      publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(
        options as unknown as PublicKeyCredentialRequestOptionsJSON,
      ),
    }),
  );
