import { useLingui } from "@lingui/react";
import type { PersonGateway } from "@selah/core/application/person";
import { byRole, type PersonCredit } from "@selah/core/domain/person";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { useQuery } from "@tanstack/react-query";
import { creditRoleNames } from "./creditLabels";
import type { LibraryActions } from "./MusicWorkList";
import { PagedSection } from "./PagedSection";
import { PersonFields, personEdit } from "./PersonFields";
import {
  personCreditsKey,
  personQuery,
  useCanChangeMusicWorks,
} from "./queries";
import { RecordDetail, type RecordPlace } from "./RecordDetail";
import { useRecordLink } from "./recordLink";
import { RecordTitle } from "./RecordParts";
import { versionName } from "./ScoreFiles";
import { useRecord } from "./useRecord";
import { useRecordEdit } from "./useRecordEdit";
import { aboutVersion } from "./versionLabels";

const messages = {
  library: /*i18n*/ { id: "library.title", message: "Library" },
  person: /*i18n*/ { id: "library.person.name", message: "Person" },
  loading: /*i18n*/ {
    id: "library.person.loading",
    message: "Loading the person…",
  },
  notFound: /*i18n*/ {
    id: "library.person.notFound",
    message: "selah cannot find this person.",
  },
  credits: /*i18n*/ {
    id: "library.person.credits",
    message: "Credited works",
  },
  loadingCredits: /*i18n*/ {
    id: "library.person.loadingCredits",
    message: "Loading the credited works…",
  },
  noCredits: /*i18n*/ {
    id: "library.person.noCredits",
    message: "No credited works yet.",
  },
};

function CreditRow({
  credit: { work, version },
}: Readonly<{ credit: PersonCredit }>) {
  const { _, i18n } = useLingui();
  const link = useRecordLink();
  if (version === null)
    return (
      <Link href={`/works/${work.id}`} routerOptions={link}>
        {work.title}
      </Link>
    );
  const number = { ...versionName, values: { number: version.catalogNumber } };
  return (
    <>
      <Link href={`/versions/${version.id}`} routerOptions={link}>
        {work.title}
      </Link>
      <span className="text-fs-xs text-ink-mute">
        {`${_(number)} · ${aboutVersion(version, i18n)}`}
      </span>
    </>
  );
}

function CreditedWorks({
  id,
  creditsOf,
}: Readonly<{ id: string; creditsOf: PersonGateway["creditsOf"] }>) {
  const { _ } = useLingui();
  return (
    <PagedSection
      title={messages.credits}
      loading={messages.loadingCredits}
      empty={messages.noCredits}
      queryKey={personCreditsKey(id)}
      load={(cursor) => creditsOf(id, cursor)}
    >
      {(items) => (
        <div className="flex flex-col gap-8">
          {byRole(items).map(({ role, credits }) => (
            <section
              key={role}
              aria-label={_(creditRoleNames[role])}
              className="flex flex-col gap-2"
            >
              <SectionHeading title={_(creditRoleNames[role])} level={3} />
              <ul className="flex flex-col divide-y divide-line border-y border-line">
                {credits.map((credit) => (
                  <li
                    key={credit.version?.id ?? credit.work.id}
                    className="flex flex-col gap-1 py-3 wrap-anywhere"
                  >
                    <CreditRow credit={credit} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PagedSection>
  );
}

/** One person with the works and versions that credit them. An editor changes the name in the same place. */
export default function PersonDetail({
  id,
  library,
  ...place
}: RecordPlace & Readonly<{ id: string; library: LibraryActions }>) {
  const { _ } = useLingui();
  const canChange = useCanChangeMusicWorks(library.role);
  const { people } = library;
  // The device keeps no copy of a person.
  const found = useRecord(
    useQuery(personQuery(people.get, id)),
    library.offline.works,
    () => undefined,
  );
  const edit = useRecordEdit(personEdit, people.update);
  const person = found.details;
  const title = person?.name ?? _(messages.person);

  return (
    <RecordDetail
      {...place}
      title={title}
      breadcrumbs={
        <Breadcrumbs>
          <Breadcrumb id="library" href="/">
            {_(messages.library)}
          </Breadcrumb>
          <Breadcrumb id="person">{title}</Breadcrumb>
        </Breadcrumbs>
      }
      found={found}
      loading={messages.loading}
      notFound={messages.notFound}
      record={
        person && (
          <article className="flex flex-col gap-8 p-6">
            <RecordTitle title={person.name} takesFocus={edit.edited} />
            <CreditedWorks id={id} creditsOf={people.creditsOf} />
          </article>
        )
      }
      canChange={canChange}
      deletion={null}
      onEdit={person && (() => edit.start(person))}
      edit={edit}
      form={
        edit.draft && (
          <PersonFields
            draft={edit.draft}
            isSaving={edit.isSaving}
            onChange={edit.change}
            onReload={edit.reload}
          />
        )
      }
    />
  );
}
