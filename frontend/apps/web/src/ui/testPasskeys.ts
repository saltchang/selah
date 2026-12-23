import type { PasskeyGateway } from "@selah/core/application/passkey";

const refused = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

/** The passkey actions of a client whose test does not use them. */
export const refusedPasskeys: PasskeyGateway = {
  list: refused,
  register: refused,
  remove: refused,
};
