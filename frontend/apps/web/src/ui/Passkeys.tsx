import { useLingui } from "@lingui/react";
import type { Passkey, PasskeyGateway } from "@selah/core/application/passkey";
import type { AppErrorKind } from "@selah/core/application/result";
import { AlertDialog } from "@selah/ui/AlertDialog";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { DataTable, type DataTableColumn } from "@selah/ui/DataTable";
import { Dialog, DialogTrigger } from "@selah/ui/Dialog";
import { Form } from "@selah/ui/Form";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useActionState, useState, type ReactElement } from "react";
import {
  endsSession,
  errors,
  isKind,
  LoadError,
  reasonOf,
  type Message,
} from "./errors";
import { textOf } from "./form";

const queryKey = ["passkeys"];

const messages = {
  title: /*i18n*/ { id: "settings.passkeys.title", message: "Passkeys" },
  about: /*i18n*/ {
    id: "settings.passkeys.about",
    message:
      "With a passkey, you sign in with your fingerprint, your face or the PIN of your device. You need no password and no TOTP code.",
  },
  loading: /*i18n*/ {
    id: "settings.passkeys.loading",
    message: "Loading your passkeys…",
  },
  empty: /*i18n*/ {
    id: "settings.passkeys.empty",
    message: "You have no passkeys.",
  },
  notOffered: /*i18n*/ {
    id: "settings.passkeys.notOffered",
    message: "This selah server has no passkeys.",
  },
  notOfferedHint: /*i18n*/ {
    id: "settings.passkeys.notOffered.hint",
    message: "The operator must set the server's public URL to a domain.",
  },
  inBrowser: /*i18n*/ {
    id: "settings.passkeys.inBrowser",
    message: "To add a passkey, open selah in your browser.",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  add: /*i18n*/ { id: "settings.passkeys.add", message: "Add a passkey" },
  name: /*i18n*/ { id: "settings.passkeys.name", message: "Name" },
  nameHint: /*i18n*/ {
    id: "settings.passkeys.name.hint",
    message: "Name the device or the App that keeps the passkey.",
  },
  invalidName: /*i18n*/ {
    id: "settings.passkeys.invalidName",
    message: "Enter a name of 1 to 100 characters.",
  },
  waiting: /*i18n*/ {
    id: "settings.passkeys.waiting",
    message: "Waiting for your device…",
  },
  alreadyAdded: /*i18n*/ {
    id: "settings.passkeys.alreadyAdded",
    message: "This device already has one of your passkeys.",
  },
  createdAt: /*i18n*/ {
    id: "settings.passkeys.createdAt",
    message: "Created",
  },
  lastUsedAt: /*i18n*/ {
    id: "settings.passkeys.lastUsedAt",
    message: "Last used",
  },
  neverUsed: /*i18n*/ {
    id: "settings.passkeys.neverUsed",
    message: "Not used yet",
  },
  actions: /*i18n*/ { id: "settings.passkeys.actions", message: "Actions" },
  remove: /*i18n*/ { id: "settings.passkeys.remove", message: "Remove" },
  removeTitle: /*i18n*/ {
    id: "settings.passkeys.remove.title",
    message: "Remove the passkey “{name}”?",
  },
  removeBody: /*i18n*/ {
    id: "settings.passkeys.remove.body",
    message:
      "You can no longer sign in with it. Delete it from your device as well.",
  },
  last: /*i18n*/ {
    id: "settings.passkeys.last",
    message:
      "This passkey is your only way to sign in, so selah keeps it. Add another passkey first.",
  },
};

const registerFailures: Record<AppErrorKind, Message> = {
  ...errors,
  alreadyExists: messages.alreadyAdded,
  invalid: messages.invalidName,
};

const removeFailures: Record<AppErrorKind, Message> = {
  ...errors,
  alreadyExists: messages.last,
};

function AddForm({
  register,
  onAdded,
}: {
  readonly register: NonNullable<PasskeyGateway["register"]>;
  readonly onAdded: () => void;
}) {
  const { _ } = useLingui();
  const [{ name, failure }, submit, pending] = useActionState(
    async (
      _previous: Readonly<{ name: string; failure: AppErrorKind | null }>,
      form: Readonly<FormData>,
    ) => {
      const typed = textOf(form, "name");
      const result = await register(typed);
      const failure = result.ok ? null : result.error.kind;
      // The list that loads again shows the sign-in page when the session ended.
      if (failure === null || endsSession(failure)) onAdded();
      return { name: typed, failure };
    },
    { name: "", failure: null },
  );
  return (
    <Form action={submit}>
      {failure && !pending && (
        <Banner tone="danger">{_(registerFailures[failure])}</Banner>
      )}
      <TextField
        label={_(messages.name)}
        description={_(messages.nameHint)}
        name="name"
        autoComplete="off"
        maxLength={100}
        defaultValue={name}
        isRequired
      />
      {pending && (
        <StateView state="loading" variant="row" title={_(messages.waiting)} />
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isDisabled={pending}>
          {_(messages.add)}
        </Button>
        <Button variant="ghost" slot="close">
          {_(messages.cancel)}
        </Button>
      </div>
    </Form>
  );
}

function Add({
  register,
  onAdded,
}: {
  readonly register: PasskeyGateway["register"];
  readonly onAdded: () => void;
}) {
  const { _ } = useLingui();
  const [isOpen, setIsOpen] = useState(false);
  if (register === null)
    return <p className="text-fs-sm">{_(messages.inBrowser)}</p>;
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button variant="secondary">{_(messages.add)}</Button>
      <Dialog title={_(messages.add)} isDismissable={false}>
        <AddForm
          register={register}
          onAdded={() => {
            setIsOpen(false);
            onAdded();
          }}
        />
      </Dialog>
    </DialogTrigger>
  );
}

function Remove({
  name,
  onRemove,
}: {
  readonly name: string;
  readonly onRemove: () => void;
}) {
  const { _ } = useLingui();
  return (
    <DialogTrigger>
      <Button variant="chip">{_(messages.remove)}</Button>
      <AlertDialog
        title={_({ ...messages.removeTitle, values: { name } })}
        actionLabel={_(messages.remove)}
        cancelLabel={_(messages.cancel)}
        variant="danger"
        onAction={onRemove}
      >
        {_(messages.removeBody)}
      </AlertDialog>
    </DialogTrigger>
  );
}

function List({
  passkeys,
  onRemove,
}: {
  readonly passkeys: readonly Passkey[];
  readonly onRemove: (id: string) => void;
}) {
  const { _, i18n } = useLingui();
  const time = (at: string) =>
    i18n.date(at, { dateStyle: "medium", timeStyle: "short" });
  const columns: readonly DataTableColumn<Passkey>[] = [
    {
      id: "name",
      name: _(messages.name),
      isRowHeader: true,
      cell: ({ name }) => <span className="wrap-anywhere">{name}</span>,
    },
    {
      id: "createdAt",
      name: _(messages.createdAt),
      cell: ({ createdAt }) => time(createdAt),
    },
    {
      id: "lastUsedAt",
      name: _(messages.lastUsedAt),
      cell: ({ lastUsedAt }) =>
        lastUsedAt === null ? _(messages.neverUsed) : time(lastUsedAt),
    },
    {
      id: "actions",
      name: _(messages.actions),
      cell: ({ id, name }) => (
        <span className="whitespace-nowrap">
          <Remove name={name} onRemove={() => onRemove(id)} />
        </span>
      ),
    },
  ];
  return (
    <DataTable
      aria-label={_(messages.title)}
      columns={columns}
      rows={passkeys}
    />
  );
}

function Loaded({
  list,
  passkeys,
  onChanged,
}: {
  readonly list: readonly Passkey[];
  readonly passkeys: PasskeyGateway;
  readonly onChanged: () => void;
}) {
  const { _ } = useLingui();
  const [failure, setFailure] = useState<AppErrorKind | null>(null);
  const changed = (kind: AppErrorKind | null) => {
    setFailure(kind);
    onChanged();
  };
  const remove = async (id: string) => {
    const result = await passkeys.remove(id);
    changed(result.ok ? null : result.error.kind);
  };
  const add = (
    <Add register={passkeys.register} onAdded={() => changed(null)} />
  );
  if (list.length === 0)
    return <StateView state="empty" title={_(messages.empty)} action={add} />;
  return (
    <>
      {failure && <Banner tone="danger">{_(removeFailures[failure])}</Banner>}
      <List passkeys={list} onRemove={(id) => void remove(id)} />
      <div>{add}</div>
    </>
  );
}

function Content({
  passkeys,
}: {
  readonly passkeys: PasskeyGateway;
}): ReactElement {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const { data, error, refetch, isFetching } = useQuery({
    queryKey,
    queryFn: async () => {
      const result = await passkeys.list();
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
  });
  if (data)
    return (
      <Loaded
        list={data}
        passkeys={passkeys}
        onChanged={() => void queryClient.invalidateQueries({ queryKey })}
      />
    );
  if (error === null || isFetching)
    return <StateView state="loading" title={_(messages.loading)} />;
  if (isKind(error, "notFound"))
    return (
      <StateView
        state="empty"
        title={_(messages.notOffered)}
        description={_(messages.notOfferedHint)}
      />
    );
  return (
    <StateView
      state="error"
      title={_(reasonOf(error))}
      action={
        <Button variant="secondary" onPress={() => void refetch()}>
          {_(messages.retry)}
        </Button>
      }
    />
  );
}

/** The member's passkeys in the personal settings. */
export function Passkeys({ passkeys }: { readonly passkeys: PasskeyGateway }) {
  const { _ } = useLingui();
  return (
    <section
      aria-label={_(messages.title)}
      className="flex flex-col gap-4 font-sans text-ink"
    >
      <SectionHeading title={_(messages.title)} />
      <p className="text-fs-sm text-ink-soft">{_(messages.about)}</p>
      <Content passkeys={passkeys} />
    </section>
  );
}
