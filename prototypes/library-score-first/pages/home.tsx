import { useEffect } from "react";
import "../../base.css";
import "../plan.css";
import AccountMenu from "../../components/AccountMenu";
import Button from "../../components/Button";
import SearchField from "../../components/SearchField";
import { search } from "../../data";
import { useRecents, useSearch } from "../../lib";
import FilterDialog from "../components/FilterDialog";
import RecentTile from "../components/RecentTile";
import WorkGroup from "../components/WorkGroup";

export default function HomePage() {
  const state = useSearch();
  const { q = "" } = state.values;
  const recents = useRecents("library-score-first");
  const { results, lyrics } = search(q.trim(), state.filters);
  const lines = Object.fromEntries(
    lyrics.map((hit) => [hit.version.number, hit.line]),
  );
  const shown = results.map(({ work }) => work.id);
  const byLyrics = [...new Set(lyrics.map((hit) => hit.work))].filter(
    (work) => !shown.includes(work.id),
  );
  const idle = !q && state.filterCount === 0;
  useEffect(() => {
    sessionStorage.setItem(
      "library-score-first.list",
      `home.html${location.search}`,
    );
  });
  return (
    <div>
      <header className="find-bar">
        <span className="wordmark">SELAH</span>
        <SearchField value={q} onChange={(text) => state.set({ q: text })} />
        <FilterDialog search={state} />
        <AccountMenu />
      </header>
      <main className="find">
        {idle && (
          <>
            <p className="find-verse">
              我的心默默無聲，專等候神。<span className="mute">詩篇 62:1</span>
            </p>
            <h2 className="eyebrow">最近開過的版本</h2>
            <div className="tiles">
              {recents.map((hit) => (
                <RecentTile
                  key={hit.version.number}
                  hit={hit}
                  when={hit.when}
                />
              ))}
            </div>
          </>
        )}
        <h2 className="eyebrow" aria-live="polite">
          {idle ? "所有作品" : `${shown.length + byLyrics.length} 件作品`}
        </h2>
        <div className="groups">
          {results.map(({ work, versions }) => (
            <WorkGroup
              key={work.id}
              work={work}
              versions={versions}
              q={q}
              lines={lines}
            />
          ))}
          {byLyrics.map((work) => (
            <WorkGroup
              key={work.id}
              work={work}
              versions={lyrics
                .filter((hit) => hit.work === work)
                .map((hit) => hit.version)}
              q={q}
              lines={lines}
            />
          ))}
        </div>
        {shown.length + byLyrics.length === 0 && (
          <div className="empty">
            <h1>找不到{q ? `「${q}」` : "符合條件的作品"}</h1>
            <p className="mute">換一個字，或減少篩選條件。</p>
            <Button pz="clear" onClick={() => state.clear()}>
              清除全部條件
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
