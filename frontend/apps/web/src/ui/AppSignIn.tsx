import { useLingui } from "@lingui/react";
import type { AppSignInRequest } from "@selah/core/application/identity";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Link } from "@selah/ui/Link";
import { StateView } from "@selah/ui/StateView";
import { useQuery } from "@tanstack/react-query";
import { useActionState } from "react";
import { endsSession, errors, LoadError } from "./errors";
import type { ListMusicWorks } from "./queries";
import { PageTitle } from "./PageTitle";

/** Authorizes the Tauri App and returns the deep link that hands the App authorization code to it. */
export type AuthorizeAppAction = (
  request: AppSignInRequest,
) => Promise<Result<string>>;

const messages = {
  checking: /*i18n*/ {
    id: "identity.appSignIn.checking",
    message: "Checking whether you are signed in…",
  },
  title: /*i18n*/ {
    id: "identity.appSignIn.title",
    message: "Sign in to the selah App",
  },
  allow: /*i18n*/ {
    id: "identity.appSignIn.allow",
    message: "Allow the App to sign in",
  },
  verifyTitle: /*i18n*/ {
    id: "identity.appSignIn.verifyTitle",
    message: "Verify for the selah App",
  },
  verify: /*i18n*/ {
    id: "identity.appSignIn.verify",
    message: "Verify and return to the App",
  },
  open: /*i18n*/ {
    id: "identity.appSignIn.open",
    message: "Open the selah App",
  },
};

type Attempt =
  | { readonly link: string; readonly failure: null }
  | { readonly link: null; readonly failure: AppErrorKind | null };

interface AllowAppProps {
  readonly authorizeApp: AuthorizeAppAction;
  readonly request: AppSignInRequest;
  readonly onUnauthenticated: () => void;
}

function AllowApp({ authorizeApp, request, onUnauthenticated }: AllowAppProps) {
  const { _ } = useLingui();
  const [attempt, submit, pending] = useActionState(
    async (): Promise<Attempt> => {
      const result = await authorizeApp(request);
      if (result.ok) return { link: result.value, failure: null };
      const { kind } = result.error;
      if (endsSession(kind)) onUnauthenticated();
      return { link: null, failure: kind };
    },
    { link: null, failure: null },
  );

  return (
    <section className="flex flex-col gap-6">
      <PageTitle>
        {_(request.reauthenticate ? messages.verifyTitle : messages.title)}
      </PageTitle>
      {attempt.failure && (
        <Banner tone="danger">{_(errors[attempt.failure])}</Banner>
      )}
      {attempt.link === null ? (
        <form action={submit}>
          <Button type="submit" isDisabled={pending}>
            {_(request.reauthenticate ? messages.verify : messages.allow)}
          </Button>
        </form>
      ) : (
        <p className="font-sans text-fs-md">
          <Link href={attempt.link}>{_(messages.open)}</Link>
        </p>
      )}
    </section>
  );
}

/** Asks the member to allow the App, once the API confirms that a member is signed in. `Shell` handles an ended session. */
export default function AppSignIn({
  list,
  ...allow
}: AllowAppProps & { readonly list: ListMusicWorks }) {
  const { _ } = useLingui();
  // shortcut: the API has no operation that only checks the session, so this loads a page of works; switch when it has one.
  const { isLoading } = useQuery({
    queryKey: ["app-sign-in-session"],
    queryFn: async () => {
      const result = await list(null);
      if (!result.ok) throw new LoadError(result.error);
      return null;
    },
    // A check that failed would load again and replace the link to the App that the member already has.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return isLoading ? (
    <StateView state="loading" title={_(messages.checking)} />
  ) : (
    <AllowApp {...allow} />
  );
}
