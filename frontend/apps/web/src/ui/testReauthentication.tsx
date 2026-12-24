import { reauthenticationPrompt } from "@selah/core/application/reauthentication";
import type { WebClient } from "./App";

const refused = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

/** The reauthentication of a client whose test does not use it. Nothing opens its prompt. */
export const noReauthentication: WebClient["reauthentication"] = {
  prompt: reauthenticationPrompt(),
  gateway: {
    methods: refused,
    withPassword: refused,
    withPasskey: refused,
    ensureRecent: refused,
  },
};
