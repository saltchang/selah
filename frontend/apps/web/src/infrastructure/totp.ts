import { createApiClient, type Fetch } from "@selah/api-client";
import type { TotpGateway } from "@selah/core/application/totp";
import { answered, done } from "./problem";

const codesOf = ({
  codes,
}: Readonly<{ codes: readonly string[] }>): readonly string[] => codes;

export const totpGateway = (
  baseUrl: string,
  fetch?: Fetch,
): Omit<TotpGateway, "ensureRecent"> => {
  const client = createApiClient(baseUrl, fetch);
  return {
    status: () =>
      answered(client.GET("/api/v1/totp"), (data) => ({
        enabled: data.enabled,
        recoveryCodesLeft: data.recovery_codes_left,
      })),
    enrol: () =>
      answered(client.POST("/api/v1/totp/enrolment"), ({ secret, uri }) => ({
        secret,
        uri,
      })),
    activate: (code) =>
      answered(
        client.POST("/api/v1/totp/activation", { body: { code } }),
        codesOf,
      ),
    deactivate: (code) =>
      done(client.POST("/api/v1/totp/deactivation", { body: { code } })),
    regenerateRecoveryCodes: (code) =>
      answered(
        client.POST("/api/v1/totp/recovery-codes", { body: { code } }),
        codesOf,
      ),
  };
};
