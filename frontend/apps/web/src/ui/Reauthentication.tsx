import { useLingui } from "@lingui/react";
import type {
  ReauthenticationGateway,
  ReauthenticationMethods,
} from "@selah/core/application/reauthentication";
import type { Result } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Dialog } from "@selah/ui/Dialog";
import { Form } from "@selah/ui/Form";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { CodeField, codeOf, CodeKindButton } from "./CodeForm";
import {
  endsSession,
  errors,
  LoadError,
  reasonOf,
  type Message,
} from "./errors";
import { textOf } from "./form";
import { SignOut, type SignOutAction } from "./SignOut";

export interface ReauthenticationStepProps {
  readonly onVerified: () => void;
  /** The session ended, so the member signs in instead. */
  readonly onSignedOut: () => void;
}

const messages = {
  title: /*i18n*/ {
    id: "identity.reauthentication.title",
    message: "Verify that it is you",
  },
  body: /*i18n*/ {
    id: "identity.reauthentication.body",
    message:
      "You signed in more than 15 minutes ago. selah continues with this change after you verify.",
  },
  loading: /*i18n*/ {
    id: "identity.reauthentication.loading",
    message: "Loading how you can verify…",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  none: /*i18n*/ {
    id: "identity.reauthentication.none",
    message: "You have no password or passkey to verify with.",
  },
  noneHint: /*i18n*/ {
    id: "identity.reauthentication.none.hint",
    message:
      "Sign out and sign in again. Then make the change within 15 minutes.",
  },
  password: /*i18n*/ { id: "identity.password", message: "Password" },
  submit: /*i18n*/ {
    id: "identity.reauthentication.submit",
    message: "Verify",
  },
  passkey: /*i18n*/ {
    id: "identity.reauthentication.passkey",
    message: "Verify with a passkey",
  },
  checking: /*i18n*/ {
    id: "identity.reauthentication.checking",
    message: "Verifying…",
  },
  passkeyWaiting: /*i18n*/ {
    id: "identity.signIn.passkeyWaiting",
    message: "Waiting for your passkey…",
  },
  passkeyRefused: /*i18n*/ {
    id: "identity.reauthentication.passkeyRefused",
    message: "selah did not accept this passkey. Try again.",
  },
  wrongPassword: /*i18n*/ {
    id: "identity.reauthentication.wrongPassword",
    message: "This password is wrong.",
  },
  wrongPasswordOrCode: /*i18n*/ {
    id: "identity.reauthentication.wrongPasswordOrCode",
    message:
      "The password or the code is wrong, or the code was already used. Enter the code that the App shows now.",
  },
};

type Method = "password" | "passkey";

type SubmitEvent = Readonly<{
  currentTarget: Readonly<EventTarget>;
  preventDefault: () => void;
}>;

const refusalOf = (
  method: Method,
  { code }: ReauthenticationMethods,
): Message => {
  if (method === "passkey") return messages.passkeyRefused;
  return code ? messages.wrongPasswordOrCode : messages.wrongPassword;
};

function CancelButton() {
  const { _ } = useLingui();
  return (
    <Button variant="ghost" slot="close">
      {_(messages.cancel)}
    </Button>
  );
}

function PasswordFields({
  needsCode,
  isRecovery,
}: {
  readonly needsCode: boolean;
  readonly isRecovery: boolean;
}) {
  const { _ } = useLingui();
  return (
    <>
      <TextField
        label={_(messages.password)}
        name="password"
        type="password"
        autoComplete="current-password"
        isRequired
      />
      {needsCode && <CodeField isRecovery={isRecovery} />}
    </>
  );
}

function MethodButtons({
  methods,
  isDisabled,
  onPasskey,
}: {
  readonly methods: ReauthenticationMethods;
  readonly isDisabled: boolean;
  readonly onPasskey: () => void;
}) {
  const { _ } = useLingui();
  return (
    <>
      {methods.password && (
        <Button type="submit" isDisabled={isDisabled}>
          {_(messages.submit)}
        </Button>
      )}
      {methods.passkey && (
        <Button
          variant={methods.password ? "secondary" : "primary"}
          onPress={onPasskey}
          isDisabled={isDisabled}
        >
          {_(messages.passkey)}
        </Button>
      )}
    </>
  );
}

function Methods({
  gateway,
  methods,
  onVerified,
  onSignedOut,
}: ReauthenticationStepProps & {
  readonly gateway: ReauthenticationGateway;
  readonly methods: ReauthenticationMethods;
}) {
  const { _ } = useLingui();
  const [isRecovery, setIsRecovery] = useState(false);
  const [failure, setFailure] = useState<Message | null>(null);
  const [pending, setPending] = useState<Method | null>(null);
  const verify = async (
    method: Method,
    answer: Readonly<Promise<Result<null>>>,
  ) => {
    setPending(method);
    const result = await answer;
    setPending(null);
    if (result.ok) {
      onVerified();
      return;
    }
    const { kind } = result.error;
    setFailure(kind === "invalid" ? refusalOf(method, methods) : errors[kind]);
    if (endsSession(kind)) onSignedOut();
  };

  return (
    <Form
      // The form of the sensitive operation can be an action that waits for this dialog. React shows no state of a
      // second action until the first one ends, so this form is no action.
      onSubmit={(event: SubmitEvent) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget as HTMLFormElement);
        void verify(
          "password",
          gateway.withPassword(
            textOf(form, "password"),
            methods.code ? codeOf(form) : null,
          ),
        );
      }}
    >
      {failure && !pending && <Banner tone="danger">{_(failure)}</Banner>}
      <p className="text-fs-sm text-ink-soft">{_(messages.body)}</p>
      {methods.password && (
        <PasswordFields needsCode={methods.code} isRecovery={isRecovery} />
      )}
      {pending && (
        <StateView
          state="loading"
          variant="row"
          title={_(
            pending === "passkey" ? messages.passkeyWaiting : messages.checking,
          )}
        />
      )}
      <div className="flex flex-wrap gap-3">
        <MethodButtons
          methods={methods}
          isDisabled={pending !== null}
          onPasskey={() => void verify("passkey", gateway.withPasskey())}
        />
        {methods.password && methods.code && (
          <CodeKindButton
            isRecovery={isRecovery}
            isDisabled={pending !== null}
            onChange={setIsRecovery}
          />
        )}
        <CancelButton />
      </div>
    </Form>
  );
}

/** Verifies the member with their passkey, or with the password and code that they sign in with. */
export function ReauthenticationStep({
  gateway,
  signOut,
  onVerified,
  onSignedOut,
}: ReauthenticationStepProps & {
  readonly gateway: ReauthenticationGateway;
  readonly signOut: SignOutAction;
}) {
  const { _ } = useLingui();
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ["reauthentication"],
    queryFn: async () => {
      const result = await gateway.methods();
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
    // The member may have added or removed a method since the dialog was last open.
    gcTime: 0,
  });
  if (data === undefined && (error === null || isFetching))
    return (
      <StateView
        state="loading"
        title={_(messages.loading)}
        action={<CancelButton />}
      />
    );
  if (data === undefined)
    return (
      <StateView
        state="error"
        title={_(reasonOf(error))}
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Button variant="secondary" onPress={() => void refetch()}>
              {_(messages.retry)}
            </Button>
            <CancelButton />
          </div>
        }
      />
    );
  if (!data.passkey && !data.password)
    return (
      // shortcut: a member who signs in only with Google or a link signs in again and repeats the change; upgrade when
      // selah verifies through Google or a link.
      <StateView
        state="empty"
        title={_(messages.none)}
        description={_(messages.noneHint)}
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <SignOut signOut={signOut} onSignedOut={onSignedOut} />
            <CancelButton />
          </div>
        }
      />
    );
  return (
    <Methods
      gateway={gateway}
      methods={data}
      onVerified={onVerified}
      onSignedOut={onSignedOut}
    />
  );
}

/** The frame of the step in which a member verifies their identity again before a sensitive operation. */
export function ReauthenticationDialog({
  onCancel,
  children,
}: {
  readonly onCancel: () => void;
  readonly children: Readonly<ReactElement>;
}) {
  const { _ } = useLingui();
  return (
    <Dialog
      isOpen
      onOpenChange={onCancel}
      isDismissable={false}
      title={_(messages.title)}
    >
      {children}
    </Dialog>
  );
}
