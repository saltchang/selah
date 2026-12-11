import type { Result } from "./result";

/** A third-party provider that members sign in with. */
export type SignInProvider = "google";

export interface IdentityGateway {
  readonly setPassword: (
    token: string,
    password: string,
  ) => Promise<Result<null>>;
  readonly signIn: (email: string, password: string) => Promise<Result<null>>;
  readonly signOut: () => Promise<Result<null>>;
  readonly signInProviders: () => Promise<Result<readonly SignInProvider[]>>;
}

export const setPassword =
  (gateway: IdentityGateway) =>
  (token: string, password: string): Promise<Result<null>> =>
    gateway.setPassword(token, password);

export const signIn =
  (gateway: IdentityGateway) =>
  (email: string, password: string): Promise<Result<null>> =>
    gateway.signIn(email, password);

export const signOut =
  (gateway: IdentityGateway) => (): Promise<Result<null>> =>
    gateway.signOut();

export const listSignInProviders =
  (gateway: IdentityGateway) =>
  (): Promise<Result<readonly SignInProvider[]>> =>
    gateway.signInProviders();
