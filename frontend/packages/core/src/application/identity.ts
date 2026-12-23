import type { Role } from "../domain/role";
import type { OfflineStorage } from "./offline";
import type { Result } from "./result";

/** A third-party provider that members sign in with. */
export type SignInProvider = "google";

/** What the Tauri App asks for when it opens `/app-sign-in#code_challenge=<challenge>&state=<state>` in the system browser. */
export interface AppSignInRequest {
  readonly codeChallenge: string;
  readonly state: string;
}

/** The sign-in methods besides the password that the deployment offers. */
export interface SignInMethods {
  readonly signInLink: boolean;
}

export interface IdentityGateway {
  readonly setPassword: (
    token: string,
    password: string,
  ) => Promise<Result<null>>;
  readonly signIn: (email: string, password: string) => Promise<Result<null>>;
  readonly signOut: () => Promise<Result<null>>;
  /** Returns an App authorization code for the member of the web session. */
  readonly authorizeApp: (codeChallenge: string) => Promise<Result<string>>;
  readonly signInProviders: () => Promise<Result<readonly SignInProvider[]>>;
  readonly signInMethods: () => Promise<Result<SignInMethods>>;
  /** Returns the role of the signed-in member. */
  readonly currentRole: () => Promise<Result<Role>>;
  /** The server keeps `app` for the browser that uses the link. */
  readonly requestSignInLink: (
    email: string,
    app: AppSignInRequest | null,
  ) => Promise<Result<null>>;
  /** Returns the App sign-in request that the browser carried, if any. */
  readonly signInWithLink: (
    token: string,
  ) => Promise<Result<AppSignInRequest | null>>;
}

export const setPassword =
  (gateway: IdentityGateway) =>
  (token: string, password: string): Promise<Result<null>> =>
    gateway.setPassword(token, password);

export const signIn =
  (gateway: IdentityGateway) =>
  (email: string, password: string): Promise<Result<null>> =>
    gateway.signIn(email, password);

/** Whether the member is signed out after `signOut`: it succeeded, or the server had already ended the session. */
export const signedOut = (result: Result<null>): boolean =>
  result.ok ||
  result.error.kind === "unauthenticated" ||
  result.error.kind === "sessionRevoked";

/** Signs out and then deletes the device's offline storage (docs/architecture/architecture.md#同步 rule 5). */
export const signOut =
  (
    gateway: Pick<IdentityGateway, "signOut">,
    storage: Pick<OfflineStorage<unknown>, "clear">,
  ) =>
  async (): Promise<Result<null>> => {
    const result = await gateway.signOut();
    if (signedOut(result)) await storage.clear();
    return result;
  };

export const authorizeApp =
  (gateway: IdentityGateway) =>
  (codeChallenge: string): Promise<Result<string>> =>
    gateway.authorizeApp(codeChallenge);
export const listSignInProviders =
  (gateway: IdentityGateway) =>
  (): Promise<Result<readonly SignInProvider[]>> =>
    gateway.signInProviders();

export const signInMethods =
  (gateway: IdentityGateway) => (): Promise<Result<SignInMethods>> =>
    gateway.signInMethods();

export const currentRole =
  (gateway: IdentityGateway) => (): Promise<Result<Role>> =>
    gateway.currentRole();

export const requestSignInLink =
  (gateway: IdentityGateway) =>
  (email: string, app: AppSignInRequest | null): Promise<Result<null>> =>
    gateway.requestSignInLink(email, app);

export const signInWithLink =
  (gateway: IdentityGateway) =>
  (token: string): Promise<Result<AppSignInRequest | null>> =>
    gateway.signInWithLink(token);
