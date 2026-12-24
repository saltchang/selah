import { useLingui } from "@lingui/react";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import { useActionState, useState, type ReactElement } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";

export const codesLeftMessage = /*i18n*/ {
  id: "totp.recoveryCodesLeft",
  message: "Recovery codes left: {count}",
};

const messages = {
  totpCode: /*i18n*/ { id: "totp.code", message: "TOTP code" },
  totpHint: /*i18n*/ {
    id: "totp.code.hint",
    message: "The 6 digits that your authenticator App shows now.",
  },
  recoveryCode: /*i18n*/ { id: "totp.recoveryCode", message: "Recovery code" },
  recoveryHint: /*i18n*/ {
    id: "totp.recoveryCode.hint",
    message: "Each recovery code works once.",
  },
  useRecoveryCode: /*i18n*/ {
    id: "totp.useRecoveryCode",
    message: "Use a recovery code",
  },
  useTotpCode: /*i18n*/ {
    id: "totp.useTotpCode",
    message: "Use a TOTP code",
  },
  checking: /*i18n*/ { id: "totp.checking", message: "Checking the code…" },
  wrong: /*i18n*/ {
    id: "totp.wrongCode",
    message:
      "This code is wrong or was already used. Enter the code that the App shows now.",
  },
  wrongRecoveryCode: /*i18n*/ {
    id: "totp.wrongRecoveryCode",
    message: "This recovery code is wrong or was already used.",
  },
};

/** The code in the form without the spaces and hyphens that group it. */
export const codeOf = (form: Readonly<FormData>): string =>
  textOf(form, "code").replaceAll(/[\s-]/gu, "");

// As the server does, so the kind of a code does not depend on the field that the member entered it in.
const isTotpCode = (code: string): boolean => /^\d{6}$/u.test(code);

/** The field for a TOTP code, or for a recovery code in its place. */
export function CodeField({ isRecovery }: { readonly isRecovery: boolean }) {
  const { _ } = useLingui();
  return isRecovery ? (
    <TextField
      key="recovery"
      label={_(messages.recoveryCode)}
      description={_(messages.recoveryHint)}
      name="code"
      autoComplete="off"
      spellCheck="false"
      isMono
      isRequired
    />
  ) : (
    <TextField
      key="totp"
      label={_(messages.totpCode)}
      description={_(messages.totpHint)}
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      isMono
      isRequired
    />
  );
}

/** Switches `CodeField` between a TOTP code and a recovery code. */
export function CodeKindButton({
  isRecovery,
  isDisabled,
  onChange,
}: {
  readonly isRecovery: boolean;
  readonly isDisabled: boolean;
  readonly onChange: (isRecovery: boolean) => void;
}) {
  const { _ } = useLingui();
  return (
    <Button
      variant="ghost"
      isDisabled={isDisabled}
      onPress={() => onChange(!isRecovery)}
    >
      {_(isRecovery ? messages.useTotpCode : messages.useRecoveryCode)}
    </Button>
  );
}

/** Asks for a TOTP code, or for a recovery code in its place, and sends it to `verify`. */
export function CodeForm<T>({
  submitLabel,
  isDanger = false,
  acceptsRecoveryCode = true,
  verify,
  onVerified,
  onFailed,
  children = null,
}: {
  readonly submitLabel: string;
  readonly isDanger?: boolean;
  readonly acceptsRecoveryCode?: boolean;
  readonly verify: (code: string) => Promise<Result<T>>;
  readonly onVerified: (value: T, usedRecoveryCode: boolean) => void;
  readonly onFailed?: (kind: AppErrorKind) => void;
  /** Another button next to the submit button, such as the one that closes the dialog. */
  readonly children?: Readonly<ReactElement> | null;
}) {
  const { _ } = useLingui();
  const [isRecovery, setIsRecovery] = useState(false);
  const [failure, submit, pending] = useActionState(
    async (
      _previous: Message | null,
      form: Readonly<FormData>,
    ): Promise<Message | null> => {
      const code = codeOf(form);
      const result = await verify(code);
      if (result.ok) {
        onVerified(result.value, !isTotpCode(code));
        return null;
      }
      const { kind } = result.error;
      onFailed?.(kind);
      if (kind !== "invalid") return errors[kind];
      return isRecovery ? messages.wrongRecoveryCode : messages.wrong;
    },
    null,
  );

  return (
    <Form action={submit}>
      {failure && !pending && <Banner tone="danger">{_(failure)}</Banner>}
      <CodeField isRecovery={isRecovery} />
      {pending && (
        <StateView state="loading" variant="row" title={_(messages.checking)} />
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          variant={isDanger ? "danger" : "primary"}
          isDisabled={pending}
        >
          {submitLabel}
        </Button>
        {children}
        {acceptsRecoveryCode && (
          <CodeKindButton
            isRecovery={isRecovery}
            isDisabled={pending}
            onChange={setIsRecovery}
          />
        )}
      </div>
    </Form>
  );
}
