import { useLingui } from "@lingui/react";
import type { VersionOfWork } from "@selah/core/domain/version";
import { Link } from "@selah/ui/Link";
import { StateView } from "@selah/ui/StateView";
import { useRef } from "react";
import { useVersion, VersionBreadcrumbs, versionStates } from "./FoundVersion";
import { LyricsSection } from "./Lyrics";
import type { LibraryActions } from "./MusicWorkList";
import { readOnly, RecordDetail, type RecordPlace } from "./RecordDetail";
import { noText } from "./RecordParts";
import { versionLabels } from "./versionLabels";

const messages = {
  sections: /*i18n*/ { id: "library.lyrics.sections", message: "Sections" },
};

function OnlyLyrics({
  known: {
    work,
    version: { language, lyrics, copyright },
  },
}: Readonly<{ known: VersionOfWork }>) {
  const { _ } = useLingui();
  const sections = useRef<HTMLDivElement>(null);
  const goTo = (index: number) => {
    const section = sections.current?.children[index];
    if (!(section instanceof HTMLElement)) return;
    section.tabIndex = -1;
    section.scrollIntoView();
    section.focus({ preventScroll: true });
  };
  if (lyrics.length === 0)
    return (
      <StateView
        state="empty"
        variant="page"
        title={_({
          ...noText.missing,
          values: { field: _(versionLabels.lyrics) },
        })}
      />
    );
  return (
    <article className="flex flex-col gap-4 p-6">
      <h1 className="text-center text-fs-3xl font-semibold wrap-anywhere">
        {work.title}
      </h1>
      <nav
        aria-label={_(messages.sections)}
        // Under the PageBar, which stays at the top.
        className="sticky top-16 flex gap-2 overflow-x-auto bg-paper py-3"
      >
        {lyrics.map(({ label }, index) => (
          // A section has no id, and two sections can have the same label.
          <Link key={index} variant="chip" onPress={() => goTo(index)}>
            {label}
          </Link>
        ))}
      </nav>
      <div
        ref={sections}
        lang={language ?? undefined}
        className="wrap-anywhere *:scroll-mt-32 *:outline-focus"
      >
        {lyrics.map((section, index) => (
          <LyricsSection key={index} section={section} size="score" />
        ))}
      </div>
      {copyright === null ? null : (
        <p className="text-center text-fs-xs wrap-anywhere whitespace-pre-line text-ink-mute">
          {copyright}
        </p>
      )}
    </article>
  );
}

/** The lyrics of a version alone, with a jump to each section. */
export default function VersionLyrics({
  id,
  library,
  ...place
}: RecordPlace & Readonly<{ id: string; library: LibraryActions }>) {
  const { found, known, title } = useVersion(library, id);
  return (
    <RecordDetail
      {...place}
      {...readOnly}
      title={title}
      breadcrumbs={
        <VersionBreadcrumbs known={known} current={versionLabels.lyrics} />
      }
      found={found}
      loading={versionStates.loading}
      notFound={versionStates.notFound}
      record={known && <OnlyLyrics known={known} />}
    />
  );
}
