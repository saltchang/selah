import { useLingui } from "@lingui/react";
import {
  creditPerson,
  type PersonGateway,
} from "@selah/core/application/person";
import type { Result } from "@selah/core/application/result";
import {
  byRole,
  rolesOf,
  type Credit,
  type CreditTarget,
} from "@selah/core/domain/person";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { AddCredit } from "./AddCredit";
import { creditRoleNames, creditsTitle } from "./creditLabels";
import { errors, isKind, reasonOf, type Message } from "./errors";
import { creditsKey, creditsQuery, peopleKey, searchKey } from "./queries";
import { useRecordLink } from "./recordLink";
import { useOnline } from "./useOnline";

const messages = {
  edit: /*i18n*/ { id: "library.credits.edit", message: "Edit credits" },
  done: /*i18n*/ { id: "library.credits.done", message: "Done" },
  loading: /*i18n*/ {
    id: "library.credits.loading",
    message: "Loading credits…",
  },
  none: /*i18n*/ { id: "library.credits.none", message: "No credits yet." },
  remove: /*i18n*/ { id: "library.credits.remove", message: "Remove" },
  removeCredit: /*i18n*/ {
    id: "library.credits.removeCredit",
    message: "Remove {role}: {name}",
  },
  added: /*i18n*/ {
    id: "library.credits.added",
    message: "Added {role}: {name}.",
  },
  removed: /*i18n*/ {
    id: "library.credits.removed",
    message: "Removed {role}: {name}.",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

type Named = Readonly<{
  role: Credit["role"];
  person: Readonly<{ name: string }>;
}>;

/** A message about one credit, such as that the editor removed it. */
const useCreditText = () => {
  const { _ } = useLingui();
  return (message: Message, { role, person }: Named) =>
    _({
      ...message,
      values: { role: _(creditRoleNames[role]), name: person.name },
    });
};

type Notice = Readonly<{ tone: "info" | "danger"; text: string }>;

/** Saves one change of the credits at a time, and says what it did. Resolves to whether selah saved the change. */
const useCreditChange = () => {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const isSaving = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const save = async (
    change: () => Promise<Result<null>>,
    done: string,
  ): Promise<boolean> => {
    if (isSaving.current) return false;
    isSaving.current = true;
    const result = await change();
    isSaving.current = false;
    setNotice(
      result.ok
        ? { tone: "info", text: done }
        : { tone: "danger", text: _(errors[result.error.kind]) },
    );
    for (const queryKey of [creditsKey, peopleKey, searchKey])
      void queryClient.invalidateQueries({ queryKey });
    return result.ok;
  };
  return { notice, save, clear: () => setNotice(null) };
};

function CreditList({
  credits,
  onRemove,
}: Readonly<{
  credits: readonly Credit[];
  /** Null while the member does not edit the credits. */
  onRemove: ((credit: Credit) => void) | null;
}>) {
  const { _ } = useLingui();
  const textOf = useCreditText();
  const online = useOnline();
  const link = useRecordLink();
  if (credits.length === 0)
    return <StateView state="empty" variant="row" title={_(messages.none)} />;
  return (
    <dl className="flex flex-col divide-y divide-line border-y border-line">
      {byRole(credits).map((group) => (
        <div key={group.role} className="flex flex-col gap-1 py-3">
          <dt className="text-fs-xs text-ink-mute">
            {_(creditRoleNames[group.role])}
          </dt>
          {group.credits.map((credit) => (
            <dd
              key={credit.person.id}
              className="flex items-center gap-3 wrap-anywhere"
            >
              <span className="min-w-0 flex-1">
                <Link href={`/people/${credit.person.id}`} routerOptions={link}>
                  {credit.person.name}
                </Link>
              </span>
              {onRemove && (
                <Button
                  variant="danger-text"
                  isDisabled={!online}
                  aria-label={textOf(messages.removeCredit, credit)}
                  onPress={() => onRemove(credit)}
                >
                  {_(messages.remove)}
                </Button>
              )}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

type CreditsProps = Readonly<{
  target: CreditTarget;
  people: PersonGateway;
  canChange: boolean;
}>;

function CreditEditor({
  target,
  people,
  canChange,
  credits,
}: CreditsProps & Readonly<{ credits: readonly Credit[] }>) {
  const { _ } = useLingui();
  const textOf = useCreditText();
  const online = useOnline();
  const [isEditing, setIsEditing] = useState(false);
  const { notice, save, clear } = useCreditChange();
  const section = useRef<HTMLElement>(null);

  const saveAndFocus = async (
    change: () => Promise<Result<null>>,
    done: string,
  ) => {
    const isSaved = await save(change, done);
    // The pressed button leaves the page with its credit, and the person field starts again after an addition.
    if (isSaved) section.current?.focus();
    return isSaved;
  };
  const remove = (credit: Credit) =>
    saveAndFocus(
      () => people.removeCredit(target, credit.role, credit.person.id),
      textOf(messages.removed, credit),
    );

  return (
    <section
      ref={section}
      aria-label={_(creditsTitle)}
      tabIndex={-1}
      className="flex flex-col gap-3 outline-offset-2 outline-focus focus-visible:outline-2"
    >
      <div className="flex items-center justify-between gap-3">
        <SectionHeading title={_(creditsTitle)} size="label" />
        {canChange && (
          <Button
            variant="ghost"
            isDisabled={!online && !isEditing}
            onPress={() => {
              setIsEditing(!isEditing);
              clear();
            }}
          >
            {_(isEditing ? messages.done : messages.edit)}
          </Button>
        )}
      </div>
      {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      <CreditList
        credits={credits}
        onRemove={isEditing ? (credit) => void remove(credit) : null}
      />
      {isEditing && (
        <AddCredit
          roles={rolesOf(target)}
          find={people.find}
          onAdd={(role, person) =>
            saveAndFocus(
              () => creditPerson(people)(target, role, person),
              textOf(messages.added, { role, person }),
            )
          }
        />
      )}
    </section>
  );
}

/** The people that a work or a version credits. An editor adds and removes them here, and each change saves at once. */
export function Credits(props: CreditsProps) {
  const { _ } = useLingui();
  const { data, error, refetch } = useQuery(
    creditsQuery(props.people.credits, props.target),
  );
  // A server that is older than the App has no credits.
  if (isKind(error, "notFound")) return null;
  if (data !== undefined) return <CreditEditor {...props} credits={data} />;
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading title={_(creditsTitle)} size="label" />
      {error === null ? (
        <StateView state="loading" variant="row" title={_(messages.loading)} />
      ) : (
        <StateView
          state="error"
          variant="row"
          title={_(reasonOf(error))}
          action={
            <Button variant="secondary" onPress={() => void refetch()}>
              {_(messages.retry)}
            </Button>
          }
        />
      )}
    </section>
  );
}
