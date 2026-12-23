import { RouterProvider } from "@tanstack/react-router";
import type { TotpGateway } from "@selah/core/application/totp";
import type { ReactElement } from "react";
import type { LibraryActions } from "./MusicWorkList";
import {
  clientRouter,
  WebSignIn,
  type Membership,
  type WebPages,
} from "./routes";

export type WebClient = WebPages & {
  readonly library: LibraryActions;
  readonly totp: TotpGateway;
  readonly membership: Membership;
};

/** The web client's router: the shared routes, with the web sign-in page and the pages that a link opens. */
const webRouter = ({ library, totp, membership, ...web }: WebClient) =>
  clientRouter({
    library,
    totp,
    membership,
    signOut: web.identity.signOut,
    SignInScreen: WebSignIn,
    guest: web.offer !== null,
    web,
  });

/** The web client. Its router has loaded the current URL, so the first render matches the prerendered sign-in page. */
export const webApp = async (client: WebClient): Promise<ReactElement> => {
  const router = webRouter(client);
  await router.load();
  return <RouterProvider router={router} />;
};
