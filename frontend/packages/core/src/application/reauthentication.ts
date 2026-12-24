import type { Result } from "./result";

/** How the signed-in member can verify their identity again. */
export interface ReauthenticationMethods {
  readonly passkey: boolean;
  readonly password: boolean;
  /** Whether the password needs a TOTP code or a recovery code with it. */
  readonly code: boolean;
}

export interface ReauthenticationGateway {
  readonly methods: () => Promise<Result<ReauthenticationMethods>>;
  readonly withPassword: (
    password: string,
    code: string | null,
  ) => Promise<Result<null>>;
  /** Asks the device for one of the member's passkeys. */
  readonly withPasskey: () => Promise<Result<null>>;
  /** Fails with `reauthenticationRequired` when the member verified their identity too long ago. */
  readonly ensureRecent: EnsureRecent;
}

export type EnsureRecent = () => Promise<Result<null>>;

/** The one question of a client whether the member can verify their identity again. */
export interface ReauthenticationPrompt {
  /** Opens the question, or joins the open one. Resolves to false when the member cancels it. */
  readonly ask: () => Promise<boolean>;
  readonly settle: (verified: boolean) => void;
  readonly isOpen: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
}

interface Question {
  readonly answer: Promise<boolean>;
  readonly resolve: (verified: boolean) => void;
}

// iOS 17, which the App supports, has no Promise.withResolvers before 17.4.
const question = (): Question => {
  let resolve: Question["resolve"] = () => {};
  const answer = new Promise<boolean>((settle) => {
    resolve = settle;
  });
  return { answer, resolve };
};

export const reauthenticationPrompt = (): ReauthenticationPrompt => {
  const listeners = new Set<() => void>();
  let open: Question | null = null;
  const announce = () => {
    for (const listener of listeners) listener();
  };
  return {
    ask: () => {
      if (open !== null) return open.answer;
      const { answer } = (open = question());
      announce();
      return answer;
    },
    settle: (verified) => {
      const asked = open;
      open = null;
      announce();
      asked?.resolve(verified);
    },
    isOpen: () => open !== null,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
