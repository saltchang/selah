import type { IdentityGateway } from "@selah/core/application/identity";
import type { Result } from "@selah/core/application/result";
import { createApiClient, type Fetch } from "@selah/api-client";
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

export const identityGateway = (
  baseUrl: string,
  fetch?: Fetch,
): IdentityGateway => {
  const client = createApiClient(baseUrl, fetch);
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
    signInProviders: async () => {
      try {
        const { data, error, response } = await client.GET(
          "/api/v1/sign-in-providers",
        );
        return data
          ? { ok: true, value: data.items }
          : failure(response.status, error);
      } catch {
        return unreachable;
      }
    },
    signInMethods: async () => {
      try {
        const { data, error, response } = await client.GET(
          "/api/v1/sign-in-methods",
        );
        return data
          ? { ok: true, value: { signInLink: data.sign_in_link } }
          : failure(response.status, error);
      } catch {
        return unreachable;
      }
    },
    requestSignInLink: (email) =>
      done(client.POST("/api/v1/sign-in-links", { body: { email } })),
    signInWithLink: (token) =>
      done(client.POST("/api/v1/sign-in-links/session", { body: { token } })),
  };
};
