import { RouterProvider } from "@tanstack/react-router";
import type { PasskeyGateway } from "@selah/core/application/passkey";
import type {
  ReauthenticationGateway,
  ReauthenticationPrompt,
} from "@selah/core/application/reauthentication";
import type { TotpGateway } from "@selah/core/application/totp";
import { lazy, type ReactElement } from "react";
import type { LibraryActions } from "./MusicWorkList";
import {
  clientRouter,
  WebSignIn,
  type Membership,
  type WebPages,
} from "./routes";

const ReauthenticationStep = lazy(async () => ({
  default: (await import("./Reauthentication")).ReauthenticationStep,
}));

export type WebClient = WebPages & {
  readonly library: LibraryActions;
  readonly totp: TotpGateway;
  readonly passkeys: PasskeyGateway;
  readonly membership: Membership;
  readonly reauthentication: Readonly<{
    prompt: ReauthenticationPrompt;
    gateway: ReauthenticationGateway;
  }>;
};

/** The web client's router: the shared routes, with the web sign-in page and the pages that a link opens. */
const webRouter = ({
  library,
  totp,
  passkeys,
  membership,
  reauthentication: { prompt, gateway },
  ...web
}: WebClient) =>
  clientRouter({
    library,
    totp,
    passkeys,
    membership,
    reauthentication: {
      prompt,
      Step: (props) => (
        <ReauthenticationStep
          {...props}
          gateway={gateway}
          signOut={web.identity.signOut}
        />
      ),
    },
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
