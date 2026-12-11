import type { OfflineStorage } from "./offline";
import type { Result } from "./result";

/** A third-party provider that members sign in with. */
export type SignInProvider = "google";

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
  readonly requestSignInLink: (email: string) => Promise<Result<null>>;
  readonly signInWithLink: (token: string) => Promise<Result<null>>;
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
  (gateway: IdentityGateway, storage: Pick<OfflineStorage<unknown>, "clear">) =>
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

export const requestSignInLink =
  (gateway: IdentityGateway) =>
  (email: string): Promise<Result<null>> =>
    gateway.requestSignInLink(email);

export const signInWithLink =
  (gateway: IdentityGateway) =>
  (token: string): Promise<Result<null>> =>
    gateway.signInWithLink(token);
