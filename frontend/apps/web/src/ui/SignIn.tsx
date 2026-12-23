import { useLingui } from "@lingui/react";
import type {
  AppSignInRequest,
  listSignInProviders,
  requestSignInLink,
  SignInProvider,
  signIn,
  signInMethods,
  SignInStep,
} from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { Link } from "@selah/ui/Link";
import { TextField } from "@selah/ui/TextField";
import { useQuery } from "@tanstack/react-query";
import { useActionState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";
import { PageTitle } from "./PageTitle";
import { useTypedBeforeHydration } from "./typedBeforeHydration";

export type SignInAction = ReturnType<typeof signIn>;
export type ListSignInProviders = ReturnType<typeof listSignInProviders>;
export type SignInMethodsAction = ReturnType<typeof signInMethods>;
export type RequestSignInLinkAction = ReturnType<typeof requestSignInLink>;

/** The sign-in methods that the server wrote into the page, so the page shows them without asking the API. */
export interface SignInOffer {
  readonly signInLink: boolean;
  readonly providers: readonly SignInProvider[];
}

/** What the sign-in page says above the form, before the member tries anything. */
export type SignInNotice =
  "passwordSet" | "linkUnusable" | "providerFailed" | "codeExpired" | null;

const messages = {
  title: /*i18n*/ { id: "identity.signIn.title", message: "Sign in" },
  passwordSet: /*i18n*/ {
    id: "identity.signIn.passwordSet",
    message: "The password is set. Sign in with it.",
  },
  email: /*i18n*/ { id: "identity.email", message: "Email" },
  password: /*i18n*/ { id: "identity.password", message: "Password" },
  submit: /*i18n*/ { id: "identity.signIn.submit", message: "Sign in" },
  google: /*i18n*/ {
    id: "identity.signIn.google",
    message: "Sign in with Google",
  },
  providerFailed: /*i18n*/ {
    id: "identity.signIn.providerFailed",
    message:
      "Signing in with Google failed. The email of the Google account must be a member's email. Try again later, or sign in another way.",
  },
  mismatch: /*i18n*/ {
    id: "identity.signIn.mismatch",
    message: "The email and the password do not match.",
  },
  requestLink: /*i18n*/ {
    id: "identity.signIn.requestLink",
    message: "Email me a sign-in link",
  },
  linkSent: /*i18n*/ {
    id: "identity.signIn.linkSent",
    message:
      "If a member has this email, selah sends a sign-in link to it. Open the link in this browser within 10 minutes.",
  },
  linkUnusable: /*i18n*/ {
    id: "identity.signIn.linkUnusable",
    message:
      "This sign-in link was used, is older than 10 minutes, is not the latest link this browser asked for, or belongs to another browser. Ask for a new link in the browser that opens it.",
  },
  codeExpired: /*i18n*/ {
    id: "identity.signIn.codeExpired",
    message: "You did not enter the code within 10 minutes. Sign in again.",
  },
  invalidEmail: /*i18n*/ {
    id: "identity.signIn.invalidEmail",
    message: "Enter a valid email.",
  },
  tooManyLinks: /*i18n*/ {
    id: "identity.signIn.tooManyLinks",
    message: "Too many sign-in links for this email. Try again in an hour.",
  },
};

const failures: Record<AppErrorKind, Message> = {
  ...errors,
  unauthenticated: messages.mismatch,
  invalid: messages.mismatch,
};

const linkFailures: Record<AppErrorKind, Message> = {
  ...errors,
  invalid: messages.invalidEmail,
  rateLimited: messages.tooManyLinks,
};

interface Attempt {
  readonly email: string;
  readonly failure: Message | null;
  readonly linkSent: boolean;
}

const noAttempt: Attempt = { email: "", failure: null, linkSent: false };

function useOffersSignInLink(
  signInMethods: SignInMethodsAction,
  offer: SignInOffer | null,
): boolean {
  const { data } = useQuery({
    queryKey: ["sign-in-methods"],
    queryFn: signInMethods,
    staleTime: Infinity,
    initialData:
      offer === null
        ? undefined
        : { ok: true as const, value: { signInLink: offer.signInLink } },
  });
  return data?.ok === true && data.value.signInLink;
}

// Without the list, the page offers only the password and the sign-in link, so a provider failure never blocks it.
export function useProviders(
  listProviders: ListSignInProviders,
  offer: SignInOffer | null,
): readonly SignInProvider[] {
  const { data = [] } = useQuery({
    initialData: offer?.providers,
    queryKey: ["sign-in-providers"],
    queryFn: async () => {
      const result = await listProviders();
      return result.ok ? result.value : [];
    },
    staleTime: Infinity,
  });
  return data;
}

interface Sent {
  readonly method: "password" | "link";
  readonly form: Readonly<FormData>;
}

interface Actions {
  readonly signIn: SignInAction;
  readonly requestSignInLink: RequestSignInLinkAction;
  /** The email and the password are right. */
  readonly onAccepted: (next: SignInStep) => void;
  /**
   * The request of the Tauri App, which a sign-in with Google or with a link carries back to `/app-sign-in`. `unread`
   * on `/app-sign-in` before the client reads the request from the URL.
   */
  readonly appSignIn: AppSignInRequest | "unread" | null;
}

export const googleSignIn = "/api/v1/sign-in/google";

const googleUrl = (
  app: AppSignInRequest | "unread" | null,
): string | undefined => {
  if (app === "unread") return undefined;
  return app === null
    ? googleSignIn
    : `${googleSignIn}?${new URLSearchParams({ code_challenge: app.codeChallenge, state: app.state }).toString()}`;
};

const attemptWith =
  ({ signIn, requestSignInLink, onAccepted, appSignIn }: Actions) =>
  async (_previous: Attempt, { method, form }: Sent): Promise<Attempt> => {
    const email = textOf(form, "email");
    if (method === "link") {
      const result = await requestSignInLink(
        email,
        appSignIn === "unread" ? null : appSignIn,
      );
      const failure = result.ok ? null : linkFailures[result.error.kind];
      return { email, failure, linkSent: result.ok };
    }
    const result = await signIn(email, textOf(form, "password"));
    if (result.ok) onAccepted(result.value);
    const failure = result.ok ? null : failures[result.error.kind];
    return { email, failure, linkSent: false };
  };

function NoticeLine({ notice }: { readonly notice: SignInNotice }) {
  const { _ } = useLingui();
  if (notice === null) return null;
  if (notice === "passwordSet")
    return <Banner>{_(messages.passwordSet)}</Banner>;
  return <Banner tone="danger">{_(messages[notice])}</Banner>;
}

export function SignIn({
  notice,
  signInMethods,
  listProviders,
  offer,
  ...actions
}: Actions & {
  readonly signInMethods: SignInMethodsAction;
  readonly listProviders: ListSignInProviders;
  readonly notice: SignInNotice;
  readonly offer: SignInOffer | null;
}) {
  const { _ } = useLingui();
  useTypedBeforeHydration();
  const offersSignInLink = useOffersSignInLink(signInMethods, offer);
  const providers = useProviders(listProviders, offer);
  const [attempt, send, pending] = useActionState(
    attemptWith(actions),
    noAttempt,
  );
  const attempted = attempt !== noAttempt;

  return (
    <Form
      action={(form: Readonly<FormData>) => send({ method: "password", form })}
    >
      <PageTitle>{_(messages.title)}</PageTitle>
      {!attempted && <NoticeLine notice={notice} />}
      {attempt.linkSent && <Banner>{_(messages.linkSent)}</Banner>}
      {attempt.failure && <Banner tone="danger">{_(attempt.failure)}</Banner>}
      <TextField
        label={_(messages.email)}
        name="email"
        type="email"
        autoComplete="username"
        spellCheck="false"
        defaultValue={attempt.email}
        isRequired
      />
      <TextField
        label={_(messages.password)}
        name="password"
        type="password"
        autoComplete="current-password"
        isRequired
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isDisabled={pending}>
          {_(messages.submit)}
        </Button>
        {offersSignInLink && (
          // formNoValidate: the password field is required only for a password sign-in.
          <Button
            variant="secondary"
            type="submit"
            formAction={(form: Readonly<FormData>) =>
              send({ method: "link", form })
            }
            formNoValidate
            isDisabled={pending}
          >
            {_(messages.requestLink)}
          </Button>
        )}
      </div>
      {providers.includes("google") && (
        <p className="font-sans text-fs-md">
          <Link
            href={googleUrl(actions.appSignIn)}
            isDisabled={actions.appSignIn === "unread"}
          >
            {_(messages.google)}
          </Link>
        </p>
      )}
    </Form>
  );
}
