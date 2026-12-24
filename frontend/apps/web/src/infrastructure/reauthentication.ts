import { createApiClient, type Fetch } from "@selah/api-client";
import type { ReauthenticationGateway } from "@selah/core/application/reauthentication";
import { answered, done } from "./problem";
import { askForPasskey, type WebauthnOptions } from "./webauthn";

export const reauthenticationGateway = (
  baseUrl: string,
  fetch?: Fetch,
): ReauthenticationGateway => {
  const client = createApiClient(baseUrl, fetch);
  return {
    methods: () =>
      answered(
        client.GET("/api/v1/reauthentication"),
        ({ passkey, password, code }) => ({ passkey, password, code }),
      ),
    withPassword: (password, code) =>
      done(
        client.POST("/api/v1/reauthentication/password", {
          body: { password, ...(code !== null && { code }) },
        }),
      ),
    withPasskey: async () => {
      const started = await answered(
        client.POST("/api/v1/reauthentication/passkey-challenge"),
        ({ options }: WebauthnOptions) => options,
      );
      if (!started.ok) return started;
      const answer = await askForPasskey(started.value);
      return answer.ok
        ? done(
            client.POST("/api/v1/reauthentication/passkey", {
              body: { credential: answer.value },
            }),
          )
        : answer;
    },
    ensureRecent: () => done(client.GET("/api/v1/recent-authentication")),
  };
};
