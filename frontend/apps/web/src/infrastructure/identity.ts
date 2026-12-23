import type {
  AppSignInRequest,
  IdentityGateway,
  SignInProvider,
  SignInStep,
} from "@selah/core/application/identity";
import { createApiClient, type Fetch } from "@selah/api-client";
import { answered, done } from "./problem";
import { askForPasskey, type WebauthnOptions } from "./webauthn";

const stepOf = (status: number): SignInStep =>
  status === 202 ? "needsCode" : "signedIn";

const appSignInOf = (
  request: Readonly<{ code_challenge: string; state: string }> | undefined,
): AppSignInRequest | null =>
  request
    ? { codeChallenge: request.code_challenge, state: request.state }
    : null;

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
      answered(
        client.POST("/api/v1/session", { body: { email, password } }),
        (_data, status) => stepOf(status),
      ),
    finishSignIn: (code) =>
      answered(
        client.POST("/api/v1/session/totp", { body: { code } }),
        (data) => data.recovery_codes_left,
      ),
    signOut: () => done(client.DELETE("/api/v1/session")),
    authorizeApp: (codeChallenge) =>
      answered(
        client.POST("/api/v1/app-authorizations", {
          body: { code_challenge: codeChallenge },
        }),
        (data) => data.code,
      ),
    signInProviders: () =>
      answered(
        client.GET("/api/v1/sign-in-providers"),
        ({ items }: Readonly<{ items: readonly SignInProvider[] }>) => items,
      ),
    signInMethods: () =>
      answered(client.GET("/api/v1/sign-in-methods"), (data) => ({
        signInLink: data.sign_in_link,
        passkey: data.passkey,
      })),
    currentRole: () => answered(client.GET("/api/v1/me"), (data) => data.role),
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
      answered(
        client.POST("/api/v1/sign-in-links/session", { body: { token } }),
        (data, status) => ({
          next: stepOf(status),
          app: appSignInOf(
            data && "code_challenge" in data ? data : data?.app_sign_in,
          ),
        }),
      ),
    signInWithPasskey: async () => {
      const started = await answered(
        client.POST("/api/v1/sign-in/passkey"),
        ({ options }: WebauthnOptions) => options,
      );
      if (!started.ok) return started;
      const answer = await askForPasskey(started.value);
      return answer.ok
        ? done(
            client.POST("/api/v1/session/passkey", {
              body: { credential: answer.value },
            }),
          )
        : answer;
    },
  };
};
