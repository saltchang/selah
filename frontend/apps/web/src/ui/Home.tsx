import { useLingui } from "@lingui/react";
import { Link } from "@selah/ui/Link";
import { Separator } from "@selah/ui/Separator";
import { verseOf } from "./dailyVerse";
import type { LibraryActions } from "./MusicWorkList";
import { SavedMusicWorks } from "./Offline";
import { RecentVersions } from "./RecentVersions";
import { SearchForm } from "./SearchForm";

const messages = {
  title: /*i18n*/ { id: "home.title", message: "Home" },
  allWorks: /*i18n*/ { id: "home.allWorks", message: "All music works" },
};

/** The first page of a signed-in member. `today` picks the verse. */
export default function Home({
  library,
  today,
  onSearch,
}: Readonly<{
  library: LibraryActions;
  today: Readonly<Date>;
  onSearch: (text: string) => void;
}>) {
  const { _ } = useLingui();
  const { reference, text } = verseOf(today);
  return (
    <>
      <h1 className="selah-visually-hidden">{_(messages.title)}</h1>
      <figure
        lang="zh-Hant"
        className="flex flex-col gap-3 pt-6 text-center md:pt-10"
      >
        <blockquote className="text-fs-display text-balance text-ink">
          {text}
        </blockquote>
        <figcaption className="text-fs-sm text-gold-text">
          {reference}
        </figcaption>
      </figure>
      <SearchForm suggest={library.suggest} onSearch={onSearch} />
      <div className="text-center">
        <Link href="/search">{_(messages.allWorks)}</Link>
      </div>
      <Separator variant="ornament" />
      <RecentVersions
        list={library.recentVersions.list}
        works={library.offline.works}
      />
      <SavedMusicWorks offline={library.offline} />
    </>
  );
}
