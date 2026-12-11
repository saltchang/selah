import { useLingui } from "@lingui/react";
import { useActionState, useEffect, useState } from "react";
import { MusicWorkList, type LibraryActions } from "web/ui/MusicWorkList";
import { textOf } from "web/ui/form";
import { Shell } from "web/ui/Shell";
import { SignOut, type SignOutAction } from "web/ui/SignOut";

/** What the App's screens need from its Rust process. */
export interface AppConnection {
  readonly server: () => Promise<string | null>;
  /** False when the member typed no http or https URL. */
  readonly setServer: (url: string) => Promise<boolean>;
  readonly signedIn: () => Promise<boolean>;
  /** Opens the sign-in page in the system browser; false when the browser does not open. */
  readonly signIn: () => Promise<boolean>;
  readonly on: (
    event: "signed-in" | "sign-in-failed" | "server-outdated" | "app-outdated",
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
  | { readonly signIn: "failed" | null }
  | "musicWorks"
  | "serverOutdated"
  | "appOutdated";

const firstView = async (connection: AppConnection): Promise<View> => {
  if ((await connection.server()) === null) return "server";
  return (await connection.signedIn()) ? "musicWorks" : { signIn: null };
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
    <section>
      <h1>{_(messages.serverTitle)}</h1>
      <form action={submit}>
        {invalid && <p role="alert">{_(messages.serverInvalid)}</p>}
        <label>
          {_(messages.serverUrl)}
          <input name="url" type="url" required autoComplete="url" />
        </label>
        <button type="submit" disabled={pending}>
          {_(messages.connect)}
        </button>
      </form>
    </section>
  );
}

function SignInInBrowser({
  signIn,
  failed,
}: {
  readonly signIn: AppConnection["signIn"];
  readonly failed: boolean;
}) {
  const { _ } = useLingui();
  const [browserFailed, submit, pending] = useActionState(
    async () => !(await signIn()),
    false,
  );

  return (
    <section>
      <h1>{_(messages.signInTitle)}</h1>
      {failed && <p role="alert">{_(messages.signInFailed)}</p>}
      {browserFailed && <p role="alert">{_(messages.browserFailed)}</p>}
      <p>{_(messages.signInHint)}</p>
      <form action={submit}>
        <button type="submit" disabled={pending}>
          {_(messages.signIn)}
        </button>
      </form>
    </section>
  );
}

function Outdated({ side }: { readonly side: "server" | "app" }) {
  const { _ } = useLingui();
  const [title, body] =
    side === "server"
      ? [messages.serverOutdatedTitle, messages.serverOutdated]
      : [messages.appOutdatedTitle, messages.appOutdated];
  return (
    <section>
      <h1>{_(title)}</h1>
      <p>{_(body)}</p>
    </section>
  );
}

/** The Tauri App: the web client's screens behind the App's own server and sign-in screens. */
export function App({
  library,
  connection,
  signOut,
}: {
  readonly library: LibraryActions;
  readonly connection: AppConnection;
  readonly signOut: SignOutAction;
}) {
  const [view, setView] = useState<View>("loading");

  useEffect(() => {
    void firstView(connection).then(setView);
    const stops = [
      connection.on("signed-in", () => setView("musicWorks")),
      connection.on("sign-in-failed", () => setView({ signIn: "failed" })),
      connection.on("server-outdated", () => setView("serverOutdated")),
      connection.on("app-outdated", () => setView("appOutdated")),
    ];
    return () => {
      for (const stop of stops) void stop.then((unlisten) => unlisten());
    };
  }, [connection]);

  return (
    <Shell
      onUnauthenticated={() => setView({ signIn: null })}
      actions={
        view === "musicWorks" ? (
          <SignOut
            signOut={signOut}
            onSignedOut={() => setView({ signIn: null })}
          />
        ) : null
      }
    >
      <>
        {view === "server" && (
          <ServerForm
            setServer={connection.setServer}
            onSet={() => setView({ signIn: null })}
          />
        )}
        {typeof view === "object" && (
          <SignInInBrowser
            signIn={connection.signIn}
            failed={view.signIn === "failed"}
          />
        )}
        {view === "musicWorks" && <MusicWorkList library={library} />}
        {view === "serverOutdated" && <Outdated side="server" />}
        {view === "appOutdated" && <Outdated side="app" />}
      </>
    </Shell>
  );
}
