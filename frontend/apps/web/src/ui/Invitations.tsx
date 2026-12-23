import { useLingui } from "@lingui/react";
import type { MemberAdministration } from "@selah/core/application/member";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import type { Invitation, InvitationStatus } from "@selah/core/domain/member";
import { AlertDialog } from "@selah/ui/AlertDialog";
import { Badge, type BadgeProps } from "@selah/ui/Badge";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { DataTable, type DataTableColumn } from "@selah/ui/DataTable";
import { Dialog, DialogTrigger } from "@selah/ui/Dialog";
import { TextField } from "@selah/ui/TextField";
import { showToast } from "@selah/ui/Toast";
import { useState } from "react";
import { errors, type Message } from "./errors";
import { PagedSection } from "./PagedSection";
import { roleNames } from "./roles";
import { useOnline } from "./useOnline";

export const invitationsKey = ["invitations"];

const messages = {
  title: /*i18n*/ { id: "admin.invitations.title", message: "Invitations" },
  loading: /*i18n*/ {
    id: "admin.invitations.loading",
    message: "Loading invitations…",
  },
  empty: /*i18n*/ {
    id: "admin.invitations.empty",
    message: "No invitations yet.",
  },
  email: /*i18n*/ { id: "identity.email", message: "Email" },
  role: /*i18n*/ { id: "admin.members.role", message: "Role" },
  status: /*i18n*/ { id: "admin.members.status", message: "Status" },
  expiresAt: /*i18n*/ {
    id: "admin.invitations.expiresAt",
    message: "Link works until",
  },
  actions: /*i18n*/ { id: "admin.invitations.actions", message: "Actions" },
  notSent: /*i18n*/ {
    id: "admin.invitations.notSent",
    message: "Mail not sent",
  },
  resend: /*i18n*/ { id: "admin.invitations.resend", message: "Send again" },
  resent: /*i18n*/ {
    id: "admin.invitations.resent",
    message: "The invitation has a new link. The earlier link does not work.",
  },
  createLink: /*i18n*/ {
    id: "admin.invitations.createLink",
    message: "Create link",
  },
  linkTitle: /*i18n*/ {
    id: "admin.invitations.link.title",
    message: "Invitation link",
  },
  linkHint: /*i18n*/ {
    id: "admin.invitations.link.hint",
    message:
      "Give this link only to the invited person. selah shows it once, and earlier links do not work anymore.",
  },
  copy: /*i18n*/ {
    id: "admin.invitations.link.copy",
    message: "Copy invitation link",
  },
  copied: /*i18n*/ {
    id: "admin.invitations.link.copied",
    message: "Invitation link copied.",
  },
  copyFailed: /*i18n*/ {
    id: "admin.invitations.link.copyFailed",
    message: "The browser did not copy the link. Select it and copy it.",
  },
  close: /*i18n*/ { id: "common.close", message: "Close" },
  revoke: /*i18n*/ { id: "admin.invitations.revoke", message: "Revoke" },
  revokeTitle: /*i18n*/ {
    id: "admin.invitations.revoke.title",
    message: "Revoke this invitation?",
  },
  revokeBody: /*i18n*/ {
    id: "admin.invitations.revoke.body",
    message:
      "The link in the mail stops working. You can invite the person again.",
  },
  keep: /*i18n*/ {
    id: "admin.invitations.revoke.keep",
    message: "Keep it",
  },
};

const statuses: Record<
  InvitationStatus,
  Readonly<{ label: Message; tone: BadgeProps["tone"] }>
> = {
  pending: {
    label: /*i18n*/ {
      id: "admin.invitations.status.pending",
      message: "Waiting for a reply",
    },
    tone: "gold",
  },
  accepted: {
    label: /*i18n*/ {
      id: "admin.invitations.status.accepted",
      message: "Accepted",
    },
    tone: "success",
  },
  expired: {
    label: /*i18n*/ {
      id: "admin.invitations.status.expired",
      message: "Expired",
    },
    tone: "danger",
  },
  revoked: {
    label: /*i18n*/ {
      id: "admin.invitations.status.revoked",
      message: "Revoked",
    },
    tone: "neutral",
  },
};

/** Copies the text to the clipboard. Resolves to false when the browser refuses. */
export type CopyText = (text: string) => Promise<boolean>;

function LinkDialog({
  link,
  copy,
  onClose,
}: Readonly<{ link: string; copy: CopyText; onClose: () => void }>) {
  const { _ } = useLingui();
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <Dialog
      title={_(messages.linkTitle)}
      size="lg"
      isOpen
      onOpenChange={onClose}
    >
      <p className="font-sans text-fs-xs text-ink-soft">
        {_(messages.linkHint)}
      </p>
      <TextField label={_(messages.linkTitle)} value={link} isReadOnly />
      <output>
        {copied !== null && (
          <Banner tone={copied ? "info" : "danger"}>
            {_(copied ? messages.copied : messages.copyFailed)}
          </Banner>
        )}
      </output>
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" slot="close">
          {_(messages.close)}
        </Button>
        <Button onPress={() => void copy(link).then(setCopied)}>
          {_(messages.copy)}
        </Button>
      </div>
    </Dialog>
  );
}

interface Handlers {
  readonly resend: (invitation: Invitation) => void;
  readonly createLink: (invitation: Invitation) => void;
  readonly revoke: (invitation: Invitation) => void;
}

function RowActions({
  invitation,
  handlers,
}: Readonly<{ invitation: Invitation; handlers: Handlers }>) {
  const { _ } = useLingui();
  const isDisabled = !useOnline();
  const { status, mail } = invitation;
  if (status === "accepted" || status === "revoked") return null;
  return (
    <div className="flex flex-wrap gap-2 whitespace-nowrap">
      {status === "pending" && mail === "notSent" && (
        <Button
          variant="chip"
          isDisabled={isDisabled}
          onPress={() => handlers.createLink(invitation)}
        >
          {_(messages.createLink)}
        </Button>
      )}
      <Button
        variant="chip"
        isDisabled={isDisabled}
        onPress={() => handlers.resend(invitation)}
      >
        {_(messages.resend)}
      </Button>
      {status === "pending" && (
        <DialogTrigger>
          <Button variant="chip" isDisabled={isDisabled}>
            {_(messages.revoke)}
          </Button>
          <AlertDialog
            title={_(messages.revokeTitle)}
            actionLabel={_(messages.revoke)}
            cancelLabel={_(messages.keep)}
            variant="danger"
            onAction={() => handlers.revoke(invitation)}
          >
            {_(messages.revokeBody)}
          </AlertDialog>
        </DialogTrigger>
      )}
    </div>
  );
}

function useColumns(
  handlers: Handlers,
): readonly DataTableColumn<Invitation>[] {
  const { _, i18n } = useLingui();
  return [
    {
      id: "email",
      name: _(messages.email),
      isRowHeader: true,
      cell: ({ email }) => <span className="wrap-anywhere">{email}</span>,
    },
    {
      id: "role",
      name: _(messages.role),
      cell: ({ role }) => (
        <span className="whitespace-nowrap">{_(roleNames[role])}</span>
      ),
    },
    {
      id: "status",
      name: _(messages.status),
      cell: ({ status, mail }) => (
        <span className="flex flex-wrap gap-1">
          <Badge tone={statuses[status].tone}>
            {_(statuses[status].label)}
          </Badge>
          {status === "pending" && mail === "notSent" && (
            <Badge tone="danger-soft">{_(messages.notSent)}</Badge>
          )}
        </span>
      ),
    },
    {
      id: "expiresAt",
      name: _(messages.expiresAt),
      cell: ({ expiresAt }) => i18n.date(expiresAt, { dateStyle: "medium" }),
    },
    {
      id: "actions",
      name: _(messages.actions),
      cell: (invitation) => (
        <RowActions invitation={invitation} handlers={handlers} />
      ),
    },
  ];
}

export function Invitations({
  administration,
  copy,
  onChanged,
}: Readonly<{
  administration: MemberAdministration;
  copy: CopyText;
  onChanged: () => void;
}>) {
  const { _ } = useLingui();
  const [failure, setFailure] = useState<AppErrorKind | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const run = async <T,>(
    request: Readonly<Promise<Result<T>>>,
    done: (value: T) => void,
  ): Promise<void> => {
    const result = await request;
    setFailure(result.ok ? null : result.error.kind);
    if (result.ok) done(result.value);
    onChanged();
  };
  const columns = useColumns({
    resend: ({ id }) =>
      void run(administration.resend(id), () =>
        showToast({ title: _(messages.resent) }, { timeout: 8000 }),
      ),
    createLink: ({ id }) => void run(administration.createLink(id), setLink),
    revoke: ({ id }) => void run(administration.revoke(id), () => {}),
  });

  return (
    <>
      {failure && <Banner tone="danger">{_(errors[failure])}</Banner>}
      <PagedSection
        title={messages.title}
        loading={messages.loading}
        empty={messages.empty}
        queryKey={invitationsKey}
        load={administration.invitations}
      >
        {(invitations) => (
          <DataTable
            aria-label={_(messages.title)}
            columns={columns}
            rows={invitations}
          />
        )}
      </PagedSection>
      {link !== null && (
        <LinkDialog link={link} copy={copy} onClose={() => setLink(null)} />
      )}
    </>
  );
}
