import { useState } from "react";
import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import { byLang, langs, workById, type Work } from "../../data";
import { url } from "../../lib";
import VersionRow from "./VersionRow";

const tabs = ["版本", "背景", "經文與主題", "相關的作品"];

type Props = {
  work: Work;
  link: (values: Record<string, string | number>) => string;
};

export default function WorkView({ work, link }: Props) {
  const [tab, setTab] = useState(tabs[0]);
  return (
    <article data-pz="WorkView">
      <header className="detail-head">
        <h1>{work.title}</h1>
        <p className="mute">{work.subtitle}</p>
        <dl className="facts">
          {[
            ["作詞", work.lyricist],
            ["作曲", work.composer],
            ["年份", work.year],
            ["經文出處", work.scripture],
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </header>
      <div className="tabs" role="tablist" aria-label="作品的內容">
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="detail-body" role="tabpanel" aria-label={tab}>
        {tab === "版本" &&
          byLang(work.versions).map(({ lang, versions }) => (
            <section key={lang}>
              <h2 className="group-title">
                {langs[lang]}
                <small>{versions.length} 個版本</small>
              </h2>
              {versions.map((version) => (
                <VersionRow
                  key={version.number}
                  version={version}
                  href={link({ work: work.id, version: version.number })}
                />
              ))}
            </section>
          ))}
        {tab === "背景" && (
          <div className="prose">
            {work.background.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <h2 className="eyebrow">詮釋說明</h2>
            <p>{work.interpretation ?? "還沒有詮釋說明。"}</p>
          </div>
        )}
        {tab === "經文與主題" && (
          <div className="prose">
            <p>{work.scripture}</p>
            <div className="chips">
              {work.themes.map((theme) => (
                <Chip key={theme} pz="theme" href={url("search", { theme })}>
                  {theme}
                </Chip>
              ))}
            </div>
          </div>
        )}
        {tab === "相關的作品" &&
          (work.related.length === 0 ? (
            <p className="mute">還沒有相關的作品。</p>
          ) : (
            work.related.map(workById).map((other) => (
              <a
                key={other.id}
                className="row version-row"
                href={link({ work: other.id })}
              >
                <span className="row-body">
                  {other.title}
                  <small>{other.subtitle}</small>
                </span>
                <Icon name="next" />
              </a>
            ))
          ))}
      </div>
    </article>
  );
}
