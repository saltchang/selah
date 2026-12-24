import type { TotpGateway } from "@selah/core/application/totp";

const refused = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

/** The TOTP actions of a client whose test does not use them. */
export const refusedTotp: TotpGateway = {
  status: refused,
  ensureRecent: refused,
  enrol: refused,
  activate: refused,
  deactivate: refused,
  regenerateRecoveryCodes: refused,
};
