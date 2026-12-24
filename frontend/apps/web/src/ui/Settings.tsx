import { useLingui } from "@lingui/react";
import type { PasskeyGateway } from "@selah/core/application/passkey";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import type {
  TotpEnrolment,
  TotpGateway,
  TotpStatus,
} from "@selah/core/application/totp";
import { Badge } from "@selah/ui/Badge";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { Dialog, DialogTrigger } from "@selah/ui/Dialog";
import { QrCode } from "@selah/ui/QrCode";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useEffect, useState, type ReactElement } from "react";
import { CodeForm, codesLeftMessage } from "./CodeForm";
import { endsSession, errors, LoadError } from "./errors";
import { focusHeading } from "./focusHeading";
import { PageTitle } from "./PageTitle";
import { Passkeys } from "./Passkeys";

const queryKey = ["totp"];

type OnFailed = (kind: AppErrorKind) => void;

const messages = {
  title: /*i18n*/ { id: "settings.title", message: "Personal settings" },
  totp: /*i18n*/ { id: "settings.totp.title", message: "TOTP" },
  about: /*i18n*/ {
    id: "settings.totp.about",
    message:
      "With TOTP, a sign-in with a password, a sign-in link or Google also needs a code from an authenticator App on your phone.",
  },
  loading: /*i18n*/ {
    id: "settings.totp.loading",
    message: "Loading your TOTP settings…",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  off: /*i18n*/ { id: "settings.totp.off", message: "TOTP is off." },
  setUp: /*i18n*/ { id: "settings.totp.setUp", message: "Set up TOTP" },
  scan: /*i18n*/ {
    id: "settings.totp.scan",
    message:
      "Scan this QR code with an authenticator App, or type the key into the App.",
  },
  qrCode: /*i18n*/ {
    id: "settings.totp.qrCode",
    message: "QR code for the authenticator App",
  },
  key: /*i18n*/ { id: "settings.totp.key", message: "Key" },
  enable: /*i18n*/ { id: "settings.totp.enable", message: "Enable TOTP" },
  on: /*i18n*/ { id: "settings.totp.on", message: "TOTP is on" },
  regenerate: /*i18n*/ {
    id: "settings.totp.regenerate",
    message: "Make new recovery codes",
  },
  regenerateBody: /*i18n*/ {
    id: "settings.totp.regenerate.body",
    message: "All your old recovery codes stop working.",
  },
  disable: /*i18n*/ { id: "settings.totp.disable", message: "Disable TOTP" },
  disableBody: /*i18n*/ {
    id: "settings.totp.disable.body",
    message:
      "A sign-in then needs no TOTP code, and your recovery codes stop working.",
  },
  codes: /*i18n*/ {
    id: "settings.totp.recoveryCodes",
    message: "Your recovery codes",
  },
  codesBody: /*i18n*/ {
    id: "settings.totp.recoveryCodes.body",
    message:
      "Save these codes in a safe place now. selah does not show them again. When you cannot use your authenticator App, each code signs you in once.",
  },
  codesSaved: /*i18n*/ {
    id: "settings.totp.recoveryCodes.saved",
    message: "I saved the codes",
  },
};

/** A step that replaces the one before it. Its heading takes the focus, so a screen reader reads where the member is. */
function Step({
  title,
  children,
}: {
  readonly title: string;
  readonly children: readonly Readonly<ReactElement>[];
}) {
  useEffect(() => {
    focusHeading("main h3");
  }, []);
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-6 font-sans text-fs-md text-ink"
    >
      <SectionHeading title={title} level={3} />
      {children}
    </section>
  );
}

function RecoveryCodes({
  codes,
  onSaved,
}: {
  readonly codes: readonly string[];
  readonly onSaved: () => void;
}) {
  const { _ } = useLingui();
  return (
    <Step title={_(messages.codes)}>
      <Banner tone="warning">{_(messages.codesBody)}</Banner>
      <Card>
        <ul className="grid gap-3 font-mono text-fs-sm sm:grid-cols-2">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
      </Card>
      <div>
        <Button onPress={onSaved}>{_(messages.codesSaved)}</Button>
      </div>
    </Step>
  );
}

const inGroups = (secret: string): string =>
  secret.replaceAll(/(.{4})(?=.)/gu, "$1 ");

function Enrol({
  enrolment,
  activate,
  onEnabled,
  onFailed,
  onCancel,
}: {
  readonly enrolment: TotpEnrolment;
  readonly activate: TotpGateway["activate"];
  readonly onEnabled: (codes: readonly string[]) => void;
  readonly onFailed: OnFailed;
  readonly onCancel: () => void;
}) {
  const { _ } = useLingui();
  return (
    <Step title={_(messages.setUp)}>
      <p>{_(messages.scan)}</p>
      <QrCode value={enrolment.uri} label={_(messages.qrCode)} />
      <dl className="flex flex-col gap-1">
        <dt className="text-fs-xs font-medium text-ink-soft">
          {_(messages.key)}
        </dt>
        <dd className="font-mono wrap-anywhere">
          {inGroups(enrolment.secret)}
        </dd>
      </dl>
      <CodeForm
        submitLabel={_(messages.enable)}
        acceptsRecoveryCode={false}
        verify={activate}
        onVerified={onEnabled}
        onFailed={onFailed}
      >
        <Button variant="ghost" onPress={onCancel}>
          {_(messages.cancel)}
        </Button>
      </CodeForm>
    </Step>
  );
}

function Off({
  enrol,
  onEnrolled,
  onFailed,
}: {
  readonly enrol: TotpGateway["enrol"];
  readonly onEnrolled: (enrolment: TotpEnrolment) => void;
  readonly onFailed: OnFailed;
}) {
  const { _ } = useLingui();
  const [failure, submit, pending] = useActionState(
    async (): Promise<AppErrorKind | null> => {
      const result = await enrol();
      if (result.ok) {
        onEnrolled(result.value);
        return null;
      }
      onFailed(result.error.kind);
      return result.error.kind;
    },
    null,
  );
  return (
    <>
      {failure && <Banner tone="danger">{_(errors[failure])}</Banner>}
      <StateView
        state="empty"
        title={_(messages.off)}
        action={
          <form action={submit}>
            <Button type="submit" isDisabled={pending}>
              {_(messages.setUp)}
            </Button>
          </form>
        }
      />
    </>
  );
}

function CodeDialog<T>({
  label,
  body,
  isDanger = false,
  ensureRecent,
  verify,
  onVerified,
  onRefused,
  onFailed,
}: {
  readonly label: string;
  readonly body: string;
  readonly isDanger?: boolean;
  readonly ensureRecent: TotpGateway["ensureRecent"];
  readonly verify: (code: string) => Promise<Result<T>>;
  readonly onVerified: (value: T) => void;
  /** Says why the dialog does not open, or null when it does. */
  readonly onRefused: (kind: AppErrorKind | null) => void;
  readonly onFailed: OnFailed;
}) {
  const { _ } = useLingui();
  const [isOpen, setIsOpen] = useState(false);
  const open = async () => {
    const recent = await ensureRecent();
    onRefused(recent.ok ? null : recent.error.kind);
    setIsOpen(recent.ok);
  };
  return (
    <DialogTrigger
      isOpen={isOpen}
      onOpenChange={(opens) => (opens ? void open() : setIsOpen(false))}
    >
      <Button variant={isDanger ? "danger-text" : "secondary"}>{label}</Button>
      <Dialog title={label} isDismissable={false}>
        <p className="text-fs-sm text-ink-soft">{body}</p>
        <CodeForm
          submitLabel={label}
          isDanger={isDanger}
          verify={verify}
          onVerified={onVerified}
          onFailed={onFailed}
        >
          <Button variant="ghost" slot="close">
            {_(messages.cancel)}
          </Button>
        </CodeForm>
      </Dialog>
    </DialogTrigger>
  );
}

function On({
  recoveryCodesLeft,
  totp,
  onDisabled,
  onNewCodes,
  onFailed,
}: {
  readonly recoveryCodesLeft: number;
  readonly totp: TotpGateway;
  readonly onDisabled: () => void;
  readonly onNewCodes: (codes: readonly string[]) => void;
  readonly onFailed: OnFailed;
}) {
  const { _ } = useLingui();
  const [refusal, setRefusal] = useState<AppErrorKind | null>(null);
  const onRefused = (kind: AppErrorKind | null) => {
    setRefusal(kind);
    if (kind !== null) onFailed(kind);
  };
  return (
    <Card>
      <div className="flex flex-col items-start gap-4">
        <Badge tone="success">{_(messages.on)}</Badge>
        {refusal && <Banner tone="danger">{_(errors[refusal])}</Banner>}
        <p className="text-fs-md">
          {_({ ...codesLeftMessage, values: { count: recoveryCodesLeft } })}
        </p>
        <div className="flex flex-wrap gap-3">
          <CodeDialog
            label={_(messages.regenerate)}
            body={_(messages.regenerateBody)}
            ensureRecent={totp.ensureRecent}
            onRefused={onRefused}
            verify={totp.regenerateRecoveryCodes}
            onVerified={onNewCodes}
            onFailed={onFailed}
          />
          <CodeDialog
            label={_(messages.disable)}
            body={_(messages.disableBody)}
            isDanger
            ensureRecent={totp.ensureRecent}
            onRefused={onRefused}
            verify={totp.deactivate}
            onVerified={onDisabled}
            onFailed={onFailed}
          />
        </div>
      </div>
    </Card>
  );
}

type Shown =
  | { readonly step: "status" }
  | { readonly step: "enrol"; readonly enrolment: TotpEnrolment }
  | { readonly step: "codes"; readonly codes: readonly string[] };

function Totp({
  totp,
  onCodesSaved,
}: {
  readonly totp: TotpGateway;
  readonly onCodesSaved?: () => void;
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const [shown, setShown] = useState<Shown>({ step: "status" });
  const { data, error, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: async () => {
      const result = await totp.status();
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
  });
  const showStatus = () => setShown({ step: "status" });
  const changed = (status: TotpStatus) =>
    queryClient.setQueryData(queryKey, status);
  // The session ended, or another tab changed TOTP. Loading the status again shows the sign-in screen or the new status.
  const reloadWhenStale: OnFailed = (kind) => {
    if (kind !== "notFound" && !endsSession(kind)) return;
    showStatus();
    void queryClient.invalidateQueries({ queryKey });
  };
  const showCodes = (codes: readonly string[]) => {
    changed({ enabled: true, recoveryCodesLeft: codes.length });
    setShown({ step: "codes", codes });
  };

  if (shown.step === "codes")
    return (
      <RecoveryCodes codes={shown.codes} onSaved={onCodesSaved ?? showStatus} />
    );
  if (shown.step === "enrol")
    return (
      <Enrol
        enrolment={shown.enrolment}
        activate={totp.activate}
        onEnabled={showCodes}
        onFailed={reloadWhenStale}
        onCancel={showStatus}
      />
    );
  if (data?.enabled === true)
    return (
      <On
        recoveryCodesLeft={data.recoveryCodesLeft}
        totp={totp}
        onDisabled={() => changed({ enabled: false, recoveryCodesLeft: 0 })}
        onNewCodes={showCodes}
        onFailed={reloadWhenStale}
      />
    );
  if (data)
    return (
      <Off
        enrol={totp.enrol}
        onEnrolled={(enrolment) => setShown({ step: "enrol", enrolment })}
        onFailed={reloadWhenStale}
      />
    );
  if (error instanceof LoadError && !isFetching)
    return (
      <StateView
        state="error"
        title={_(errors[error.appError.kind])}
        action={
          <Button variant="secondary" onPress={() => void refetch()}>
            {_(messages.retry)}
          </Button>
        }
      />
    );
  return <StateView state="loading" title={_(messages.loading)} />;
}

/** The member's TOTP, with its heading and what it does. */
export function TotpSection({
  totp,
  onCodesSaved,
}: {
  readonly totp: TotpGateway;
  /** Replaces the return to the status after the member saved the recovery codes. */
  readonly onCodesSaved?: () => void;
}) {
  const { _ } = useLingui();
  return (
    <section
      aria-label={_(messages.totp)}
      className="flex flex-col gap-4 font-sans text-ink"
    >
      <SectionHeading title={_(messages.totp)} />
      <p className="text-fs-sm text-ink-soft">{_(messages.about)}</p>
      <Totp totp={totp} onCodesSaved={onCodesSaved} />
    </section>
  );
}

export default function Settings({
  totp,
  passkeys,
}: {
  readonly totp: TotpGateway;
  readonly passkeys: PasskeyGateway;
}) {
  const { _ } = useLingui();
  return (
    <>
      <PageTitle>{_(messages.title)}</PageTitle>
      <TotpSection totp={totp} />
      <Passkeys passkeys={passkeys} />
    </>
  );
}
