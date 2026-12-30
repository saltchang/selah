import { useState } from "react";
import AccountMenu from "../../components/AccountMenu";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import Mark from "../../components/Mark";
import SearchField from "../../components/SearchField";
import { facets, keyText, search } from "../../data";
import type { Search } from "../../lib";

type Props = {
  state: Search;
  selected?: string;
  link: (values: Record<string, string | number>) => string;
};

export default function ListPane({ state, selected, link }: Props) {
  const { q = "" } = state.values;
  const [filtering, setFiltering] = useState(false);
  const { results, lyrics } = search(q.trim(), state.filters);
  const ids = results.map(({ work }) => work.id);
  const byLyrics = lyrics.filter(
    (hit, i) =>
      !ids.includes(hit.work.id) &&
      lyrics.findIndex((x) => x.work === hit.work) === i,
  );
  const rows = [
    ...results.map((x) => ({ ...x, line: "" })),
    ...byLyrics.map(({ work, version, line }) => ({
      work,
      versions: [version],
      line,
    })),
  ];
  return (
    <aside data-pz="ListPane" className="list-pane" aria-label="曲庫">
      <div className="list-head">
        <div className="list-top">
          <a className="wordmark" href="library.html">
            SELAH
          </a>
          <AccountMenu />
        </div>
        <SearchField value={q} onChange={(text) => state.set({ q: text })} />
        <div className="list-top">
          <span className="small mute" aria-live="polite">
            {rows.length} 件作品
          </span>
          <Button
            pz="filter"
            look="plain"
            pressed={filtering}
            onClick={() => setFiltering(!filtering)}
          >
            <Icon name="filter" />
            篩選{state.filterCount > 0 && `（${state.filterCount}）`}
          </Button>
        </div>
      </div>
      {filtering && (
        <div className="list-filters">
          {facets.map(({ id, label, options }) => (
            <section key={id}>
              <h2 className="eyebrow">{label}</h2>
              <div className="chips">
                {options.map(({ value, label: text }) => (
                  <Chip
                    key={value}
                    pz={id}
                    on={state.filters[id].includes(value)}
                    onClick={() => state.toggle(id, value)}
                  >
                    {text}
                  </Chip>
                ))}
              </div>
            </section>
          ))}
          <Button pz="clear" onClick={() => state.clear()}>
            清除全部條件
          </Button>
        </div>
      )}
      <ul>
        {rows.map(({ work, versions, line }) => (
          <li key={work.id}>
            <a
              className="row list-row"
              href={link({ version: versions[0].number })}
              aria-current={selected === work.id ? "true" : undefined}
            >
              <span className="row-body">
                <Mark text={work.title} q={q} />
                <small>
                  <Mark text={line || (work.subtitle ?? "")} q={q} />
                </small>
              </span>
              <span className="mono small mute list-keys">
                {[...new Set(versions.map((x) => keyText(x.key)))].join(" ")}
              </span>
            </a>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="empty">
            找不到{q ? `「${q}」` : "符合條件的作品"}
            <span className="mute">換一個字，或減少篩選條件。</span>
          </li>
        )}
      </ul>
    </aside>
  );
}
