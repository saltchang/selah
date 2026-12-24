import { useLingui } from "@lingui/react";
import type {
  ReauthenticationGateway,
  ReauthenticationMethods,
} from "@selah/core/application/reauthentication";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Dialog } from "@selah/ui/Dialog";
import { Form } from "@selah/ui/Form";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import { useQuery } from "@tanstack/react-query";
import { useActionState, useState, type ReactElement } from "react";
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

interface Sent {
  readonly method: "password" | "passkey";
  readonly form: Readonly<FormData>;
}

const refusalOf = (
  method: Sent["method"],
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

// The password's button comes first, because Enter in a field presses the first submit button.
function MethodButtons({
  methods,
  isDisabled,
  onPasskey,
}: {
  readonly methods: ReauthenticationMethods;
  readonly isDisabled: boolean;
  readonly onPasskey: (form: Readonly<FormData>) => void;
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
          type="submit"
          formAction={onPasskey}
          formNoValidate
          isDisabled={isDisabled}
        >
          {_(messages.passkey)}
        </Button>
      )}
    </>
  );
}

const verify = (
  gateway: ReauthenticationGateway,
  { code }: ReauthenticationMethods,
  { method, form }: Sent,
) =>
  method === "passkey"
    ? gateway.withPasskey()
    : gateway.withPassword(
        textOf(form, "password"),
        code ? codeOf(form) : null,
      );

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
  const [sent, setSent] = useState<Sent["method"]>("password");
  const [failure, send, pending] = useActionState(
    async (_previous: Message | null, next: Sent): Promise<Message | null> => {
      const result = await verify(gateway, methods, next);
      if (result.ok) {
        onVerified();
        return null;
      }
      const { kind } = result.error;
      if (endsSession(kind)) onSignedOut();
      return kind === "invalid"
        ? refusalOf(next.method, methods)
        : errors[kind];
    },
    null,
  );
  const submit = (method: Sent["method"]) => (form: Readonly<FormData>) => {
    setSent(method);
    send({ method, form });
  };

  return (
    <Form action={submit(methods.password ? "password" : "passkey")}>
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
            sent === "passkey" ? messages.passkeyWaiting : messages.checking,
          )}
        />
      )}
      <div className="flex flex-wrap gap-3">
        <MethodButtons
          methods={methods}
          isDisabled={pending}
          onPasskey={submit("passkey")}
        />
        {methods.password && methods.code && (
          <CodeKindButton
            isRecovery={isRecovery}
            isDisabled={pending}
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
