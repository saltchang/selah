import type { Result } from "./result";

export interface IdentityGateway {
  readonly setPassword: (
    token: string,
    password: string,
  ) => Promise<Result<null>>;
  readonly signIn: (email: string, password: string) => Promise<Result<null>>;
  readonly signOut: () => Promise<Result<null>>;
  /** Returns an App authorization code for the member of the web session. */
  readonly authorizeApp: (codeChallenge: string) => Promise<Result<string>>;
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

export const authorizeApp =
  (gateway: IdentityGateway) =>
  (codeChallenge: string): Promise<Result<string>> =>
    gateway.authorizeApp(codeChallenge);
