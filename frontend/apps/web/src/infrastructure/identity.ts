import type { IdentityGateway } from "@selah/core/application/identity";
import type { Result } from "@selah/core/application/result";
import { createApiClient } from "@selah/api-client";
import { failure, unreachable } from "./problem";

type Answer = Readonly<{
  error?: Readonly<{ request_id?: string }>;
  response: Response;
}>;

const done = async (
  request: Readonly<Promise<Answer>>,
): Promise<Result<null>> => {
  try {
    const { error, response } = await request;
    return response.ok
      ? { ok: true, value: null }
      : failure(response.status, error);
  } catch {
    return unreachable;
  }
};

export const identityGateway = (baseUrl: string): IdentityGateway => {
  const client = createApiClient(baseUrl);
  return {
    setPassword: (token, password) =>
      done(
        client.POST("/api/v1/password-setup", { body: { token, password } }),
      ),
    signIn: (email, password) =>
      done(client.POST("/api/v1/session", { body: { email, password } })),
    signOut: () => done(client.DELETE("/api/v1/session")),
    authorizeApp: async (codeChallenge) => {
      try {
        const { data, error, response } = await client.POST(
          "/api/v1/app-authorizations",
          { body: { code_challenge: codeChallenge } },
        );
        return data
          ? { ok: true, value: data.code }
          : failure(response.status, error);
      } catch {
        return unreachable;
      }
    },
  };
};
