import { useLingui } from "@lingui/react";
import type { PasskeyGateway } from "@selah/core/application/passkey";
import type { ReauthenticationPrompt } from "@selah/core/application/reauthentication";
import type { TotpGateway } from "@selah/core/application/totp";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { TextField } from "@selah/ui/TextField";
import { useActionState, useEffect, useState } from "react";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { textOf } from "web/ui/form";
import { PageTitle } from "web/ui/PageTitle";
import type { ReauthenticationStepProps } from "web/ui/Reauthentication";
import { Routes, type Membership, type SignInScreenProps } from "web/ui/routes";
import { Shell } from "web/ui/Shell";
import type { SignOutAction } from "web/ui/SignOut";

/** What the App's screens need from its Rust process. */
export interface AppConnection {
  readonly server: () => Promise<string | null>;
  /** False when the member typed no http or https URL. */
  readonly setServer: (url: string) => Promise<boolean>;
  readonly signedIn: () => Promise<boolean>;
  /** Opens the sign-in page in the system browser; false when the browser does not open. */
  readonly signIn: () => Promise<boolean>;
  /** Opens the page that verifies the member again in the system browser; false when the browser does not open. */
  readonly reauthenticate: () => Promise<boolean>;
  readonly on: (
    event:
      | "signed-in"
      | "sign-in-failed"
      | "reauthenticated"
      | "reauthentication-failed"
      | "server-outdated"
      | "app-outdated",
    handler: () => void,
  ) => Promise<() => void>;
}

const messages = {
  serverTitle: /*i18n*/ {
    id: "app.server.title",
    message: "Connect to your church's selah",
  },
  serverUrl: /*i18n*/ { id: "app.server.url", message: "Server URL" },
  serverInvalid: /*i18n*/ {
    id: "app.server.invalid",
    message:
      "Type the URL that starts with https://, such as https://selah.example.org.",
  },
  connect: /*i18n*/ { id: "app.server.connect", message: "Connect" },
  signInTitle: /*i18n*/ { id: "app.signIn.title", message: "Sign in" },
  signInHint: /*i18n*/ {
    id: "app.signIn.hint",
    message:
      "You sign in in the browser. The browser then opens the App again.",
  },
  signIn: /*i18n*/ {
    id: "app.signIn.openBrowser",
    message: "Sign in in the browser",
  },
  signInFailed: /*i18n*/ {
    id: "app.signIn.failed",
    message: "The sign-in did not finish. Sign in again.",
  },
  browserFailed: /*i18n*/ {
    id: "app.signIn.browserFailed",
    message: "The App cannot open the browser.",
  },
  reauthenticationHint: /*i18n*/ {
    id: "app.reauthentication.hint",
    message:
      "You signed in more than 15 minutes ago. Verify in the browser. The browser then opens the App again, and selah continues with this change.",
  },
  reauthenticate: /*i18n*/ {
    id: "app.reauthentication.openBrowser",
    message: "Verify in the browser",
  },
  reauthenticationFailed: /*i18n*/ {
    id: "app.reauthentication.failed",
    message: "selah could not verify you. Try again.",
  },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  serverOutdatedTitle: /*i18n*/ {
    id: "app.serverOutdated.title",
    message: "The selah server needs an upgrade",
  },
  serverOutdated: /*i18n*/ {
    id: "app.serverOutdated.body",
    message:
      "This App does not work with the release of selah that your church runs. Ask the operator of your church's selah to upgrade it.",
  },
  appOutdatedTitle: /*i18n*/ {
    id: "app.appOutdated.title",
    message: "The App needs an update",
  },
  appOutdated: /*i18n*/ {
    id: "app.appOutdated.body",
    message:
      "Your church runs a newer release of selah than this App works with. Update the App from the app store.",
  },
};

type View =
  | "loading"
  | "server"
  | { readonly guest: boolean }
  | "serverOutdated"
  | "appOutdated";

const firstView = async (connection: AppConnection): Promise<View> => {
  if ((await connection.server()) === null) return "server";
  return { guest: !(await connection.signedIn()) };
};

function ServerForm({
  setServer,
  onSet,
}: {
  readonly setServer: AppConnection["setServer"];
  readonly onSet: () => void;
}) {
  const { _ } = useLingui();
  const [invalid, submit, pending] = useActionState(
    async (_previous: boolean, form: Readonly<FormData>) => {
      const set = await setServer(textOf(form, "url"));
      if (set) onSet();
      return !set;
    },
    false,
  );

  return (
    <Form action={submit}>
      <PageTitle>{_(messages.serverTitle)}</PageTitle>
      {invalid && <Banner tone="danger">{_(messages.serverInvalid)}</Banner>}
      <TextField
        label={_(messages.serverUrl)}
        name="url"
        type="url"
        autoComplete="url"
        isRequired
      />
      <div>
        <Button type="submit" isDisabled={pending}>
          {_(messages.connect)}
        </Button>
      </div>
    </Form>
  );
}

function SignInInBrowser({
  connection,
  onSignedIn,
}: {
  readonly connection: AppConnection;
  readonly onSignedIn: () => void;
}) {
  const { _ } = useLingui();
  const [failed, setFailed] = useState(false);
  const [browserFailed, submit, pending] = useActionState(
    async () => !(await connection.signIn()),
    false,
  );

  useEffect(() => {
    const stops = [
      connection.on("signed-in", onSignedIn),
      connection.on("sign-in-failed", () => setFailed(true)),
    ];
    return () => {
      for (const stop of stops) void stop.then((unlisten) => unlisten());
    };
  }, [connection, onSignedIn]);

  return (
    <section className="flex flex-col gap-6">
      <PageTitle>{_(messages.signInTitle)}</PageTitle>
      {failed && <Banner tone="danger">{_(messages.signInFailed)}</Banner>}
      {browserFailed && (
        <Banner tone="danger">{_(messages.browserFailed)}</Banner>
      )}
      <p className="font-sans text-fs-md text-ink">{_(messages.signInHint)}</p>
      <form action={submit}>
        <Button type="submit" isDisabled={pending}>
          {_(messages.signIn)}
        </Button>
      </form>
    </section>
  );
}

function ReauthenticateInBrowser({
  connection,
  onVerified,
}: {
  readonly connection: AppConnection;
  readonly onVerified: ReauthenticationStepProps["onVerified"];
}) {
  const { _ } = useLingui();
  const [failed, setFailed] = useState(false);
  const [browserFailed, setBrowserFailed] = useState(false);
  const [pending, setPending] = useState(false);
  // The form of the sensitive operation can be an action that waits for this dialog. React shows no state of a second
  // action until the first one ends, so this form is no action.
  const verify = async () => {
    setFailed(false);
    setBrowserFailed(false);
    setPending(true);
    setBrowserFailed(!(await connection.reauthenticate()));
    setPending(false);
  };

  useEffect(() => {
    const stops = [
      connection.on("reauthenticated", onVerified),
      connection.on("reauthentication-failed", () => setFailed(true)),
    ];
    return () => {
      for (const stop of stops) void stop.then((unlisten) => unlisten());
    };
  }, [connection, onVerified]);

  return (
    <Form
      onSubmit={(event: Readonly<{ preventDefault: () => void }>) => {
        event.preventDefault();
        void verify();
      }}
    >
      {failed && (
        <Banner tone="danger">{_(messages.reauthenticationFailed)}</Banner>
      )}
      {browserFailed && (
        <Banner tone="danger">{_(messages.browserFailed)}</Banner>
      )}
      <p className="text-fs-sm text-ink-soft">
        {_(messages.reauthenticationHint)}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isDisabled={pending}>
          {_(messages.reauthenticate)}
        </Button>
        <Button variant="ghost" slot="close">
          {_(messages.cancel)}
        </Button>
      </div>
    </Form>
  );
}

function Outdated({ side }: { readonly side: "server" | "app" }) {
  const { _ } = useLingui();
  const [title, body] =
    side === "server"
      ? [messages.serverOutdatedTitle, messages.serverOutdated]
      : [messages.appOutdatedTitle, messages.appOutdated];
  return (
    <section className="flex flex-col gap-4">
      <PageTitle>{_(title)}</PageTitle>
      <p className="font-sans text-fs-md text-ink">{_(body)}</p>
    </section>
  );
}

/** The screens that send the member to the system browser. They stay the same components in every render. */
function useBrowserScreens(connection: AppConnection) {
  const [SignInScreen] = useState(
    () =>
      function AppSignIn({ onSignedIn }: SignInScreenProps) {
        return (
          <SignInInBrowser connection={connection} onSignedIn={onSignedIn} />
        );
      },
  );
  const [Step] = useState(
    () =>
      function AppReauthentication({ onVerified }: ReauthenticationStepProps) {
        return (
          <ReauthenticateInBrowser
            connection={connection}
            onVerified={onVerified}
          />
        );
      },
  );
  return { SignInScreen, Step };
}

/** The Tauri App: the App's own server screen, then the web client's routes with the App's sign-in screen. */
export function App({
  library,
  totp,
  passkeys,
  membership,
  connection,
  prompt,
  signOut,
}: {
  readonly library: LibraryActions;
  readonly totp: TotpGateway;
  readonly passkeys: PasskeyGateway;
  readonly membership: Membership;
  readonly connection: AppConnection;
  readonly prompt: ReauthenticationPrompt;
  readonly signOut: SignOutAction;
}) {
  const [view, setView] = useState<View>("loading");
  const { SignInScreen, Step } = useBrowserScreens(connection);

  useEffect(() => {
    void firstView(connection).then(setView);
    const stops = [
      connection.on("server-outdated", () => setView("serverOutdated")),
      connection.on("app-outdated", () => setView("appOutdated")),
    ];
    return () => {
      for (const stop of stops) void stop.then((unlisten) => unlisten());
    };
  }, [connection]);

  if (typeof view === "object")
    return (
      <Routes
        client={{
          library,
          totp,
          passkeys,
          membership,
          reauthentication: { prompt, Step },
          signOut,
          SignInScreen,
          guest: view.guest,
          web: null,
        }}
      />
    );
  return (
    <Shell
      onUnauthenticated={() => setView({ guest: true })}
      onMfaRequired={() => setView({ guest: false })}
      actions={null}
    >
      <>
        {view === "server" && (
          <ServerForm
            setServer={connection.setServer}
            onSet={() => setView({ guest: true })}
          />
        )}
        {view === "serverOutdated" && <Outdated side="server" />}
        {view === "appOutdated" && <Outdated side="app" />}
      </>
    </Shell>
  );
}
