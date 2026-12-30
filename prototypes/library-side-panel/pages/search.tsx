import { useEffect } from "react";
import "../../base.css";
import "../plan.css";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import Mark from "../../components/Mark";
import { find, search, workById } from "../../data";
import { url, useSearch } from "../../lib";
import FacetBar from "../components/FacetBar";
import ResultCard from "../components/ResultCard";
import SearchBox from "../components/SearchBox";
import SidePanel from "../components/SidePanel";
import VersionView from "../components/VersionView";
import WorkView from "../components/WorkView";

const types = {
  all: "全部",
  work: "作品",
  person: "人物",
  theme: "主題",
  lyric: "歌詞",
};

export default function SearchPage() {
  const state = useSearch();
  const { values, set } = state;
  const { q = "", type = "all" } = values;
  const found = search(q, state.filters);
  const counts = {
    all:
      found.results.length +
      found.people.length +
      found.themes.length +
      found.lyrics.length,
    work: found.results.length,
    person: found.people.length,
    theme: found.themes.length,
    lyric: found.lyrics.length,
  };
  const list = { ...values, work: "", version: "" };
  const link = (next: Record<string, string | number>) =>
    url("search", { ...list, ...next });
  const shows = (kind: string) => type === "all" || type === kind;
  useEffect(() => {
    sessionStorage.setItem("library-side-panel.list", url("search", list));
  });
  return (
    <div>
      <header className="results-head">
        <div className="results-search">
          <Button pz="home" look="icon" label="返回首頁" href="home.html">
            <Icon name="back" />
          </Button>
          <SearchBox
            key={q}
            q={q}
            onSubmit={(text) => set({ q: text, type: "" })}
          />
        </div>
        {q && (
          <div className="results-band">
            <div className="chips chips-scroll">
              {Object.entries(types)
                .filter(
                  ([id]) =>
                    id === "all" || counts[id as keyof typeof counts] > 0,
                )
                .map(([id, text]) => (
                  <Chip
                    key={id}
                    pz={id}
                    on={type === id}
                    count={counts[id as keyof typeof counts]}
                    onClick={() => set({ type: id === "all" ? "" : id })}
                  >
                    {text}
                  </Chip>
                ))}
            </div>
          </div>
        )}
        <div className="results-band">
          <FacetBar search={state} />
        </div>
      </header>
      <main className="results">
        {counts.all === 0 && (
          <div className="empty">
            <h1>找不到{q ? `「${q}」` : "符合條件的作品"}</h1>
            <p className="mute">換一個字，或減少篩選條件。</p>
            <Button pz="clear" onClick={() => state.clear()}>
              清除全部條件
            </Button>
          </div>
        )}
        {shows("work") && found.results.length > 0 && (
          <section>
            <h2 className="eyebrow">作品 {found.results.length}</h2>
            {found.results.map(({ work, versions }, i) => (
              <ResultCard
                key={work.id + versions.length}
                work={work}
                versions={versions}
                q={q}
                defaultOpen={i === 0}
                link={link}
              />
            ))}
          </section>
        )}
        {shows("person") && found.people.length > 0 && (
          <section>
            <h2 className="eyebrow">人物 {found.people.length}</h2>
            {found.people.map((person) => (
              <a
                key={person.name}
                className="card row"
                href={url("search", { q: person.name })}
              >
                <span className="row-body">
                  <Mark text={person.name} q={q} />
                  <small>{person.count} 首作品</small>
                </span>
                <Icon name="next" />
              </a>
            ))}
          </section>
        )}
        {shows("theme") && found.themes.length > 0 && (
          <section>
            <h2 className="eyebrow">主題 {found.themes.length}</h2>
            {found.themes.map((theme) => (
              <a
                key={theme.name}
                className="card row"
                href={url("search", { theme: theme.name })}
              >
                <span className="row-body">
                  <Mark text={theme.name} q={q} />
                  <small>{theme.count} 首作品</small>
                </span>
                <Icon name="next" />
              </a>
            ))}
          </section>
        )}
        {shows("lyric") && found.lyrics.length > 0 && (
          <section>
            <h2 className="eyebrow">歌詞 {found.lyrics.length}</h2>
            {found.lyrics.map(({ work, version, line }) => (
              <a
                key={version.number}
                className="card row"
                href={link({ work: work.id, version: version.number })}
              >
                <span className="row-body">
                  <Mark text={line} q={q} />
                  <small>
                    {work.title} · 編號 {version.number}
                  </small>
                </span>
                <Icon name="next" />
              </a>
            ))}
          </section>
        )}
      </main>
      {values.work && !values.version && (
        <SidePanel
          label="作品詳情"
          expand={url("work", { work: values.work })}
          close={link({})}
        >
          <WorkView work={workById(values.work)} link={link} />
        </SidePanel>
      )}
      {values.version && (
        <SidePanel
          label="版本詳情"
          back={link({ work: find(values.version).work.id })}
          expand={url("version", { version: values.version })}
          close={link({})}
        >
          <VersionView hit={find(values.version)} />
        </SidePanel>
      )}
    </div>
  );
}
