import type {
  AppSignInRequest,
  IdentityGateway,
} from "@selah/core/application/identity";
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

const carried = async (
  request: Readonly<
    Promise<
      Answer & {
        data?: Readonly<{ code_challenge: string; state: string }>;
      }
    >
  >,
): Promise<Result<AppSignInRequest | null>> => {
  try {
    const { data, error, response } = await request;
    if (!response.ok) return failure(response.status, error);
    return {
      ok: true,
      value: data
        ? { codeChallenge: data.code_challenge, state: data.state }
        : null,
    };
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
    currentRole: async () => {
      try {
        const { data, error, response } = await client.GET("/api/v1/me");
        return data
          ? { ok: true, value: data.role }
          : failure(response.status, error);
      } catch {
        return unreachable;
      }
    },
    requestSignInLink: (email, app) =>
      done(
        client.POST("/api/v1/sign-in-links", {
          body: {
            email,
            ...(app && {
              app_sign_in: {
                code_challenge: app.codeChallenge,
                state: app.state,
              },
            }),
          },
        }),
      ),
    signInWithLink: (token) =>
      carried(
        client.POST("/api/v1/sign-in-links/session", { body: { token } }),
      ),
  };
};
