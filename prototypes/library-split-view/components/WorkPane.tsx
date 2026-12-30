import { useState } from "react";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import ScoreSheet from "../../components/ScoreSheet";
import { keyText, lyricsOf, scoreTypes, workById, type Hit } from "../../data";
import { url, usePages, useRecents } from "../../lib";
import VersionPicker from "./VersionPicker";

const tabs = ["樂譜", "歌詞", "作品介紹"];

type Props = {
  hit: Hit;
  back: string;
  link: (values: Record<string, string | number>) => string;
};

export default function WorkPane({ hit, back, link }: Props) {
  const { work, version } = hit;
  useRecents("library-split-view", version.number);
  const [tab, setTab] = useState(tabs[0]);
  const [type, setType] = useState(version.scores[0]);
  const { page, go } = usePages(version.pages);
  return (
    <main data-pz="WorkPane" className="work-pane">
      <header className="work-head">
        <div className="only-phone">
          <Button pz="back" look="icon" label="返回列表" href={back}>
            <Icon name="back" />
          </Button>
        </div>
        <div className="row-body">
          <h1>{work.title}</h1>
          <p className="mute">{work.subtitle}</p>
        </div>
        <Button
          pz="service"
          look="primary"
          href={url("service", { version: version.number, type })}
        >
          <Icon name="full" />
          服事模式
        </Button>
      </header>
      <VersionPicker hit={hit} link={link} />
      <div className="tabs" role="tablist" aria-label="內容">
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
      <div role="tabpanel" aria-label={tab} className="work-body">
        {tab === "樂譜" && (
          <>
            <div className="work-tools">
              <div className="chips">
                {version.scores.map((id) => (
                  <Chip
                    key={id}
                    pz={id}
                    on={id === type}
                    onClick={() => setType(id)}
                  >
                    {scoreTypes[id]}
                  </Chip>
                ))}
              </div>
              <span className="small mute">
                {version.meter} · {version.bpm} BPM
              </span>
              <span className="work-turn">
                <Button
                  pz="previous"
                  look="icon"
                  label="上一頁"
                  disabled={page === 1}
                  onClick={() => go(-1)}
                >
                  <Icon name="back" />
                </Button>
                <span className="mono small">
                  {page} / {version.pages}
                </span>
                <Button
                  pz="next"
                  look="icon"
                  label="下一頁"
                  disabled={page === version.pages}
                  onClick={() => go(1)}
                >
                  <Icon name="next" />
                </Button>
              </span>
            </div>
            <ScoreSheet hit={hit} type={type} page={page} />
          </>
        )}
        {tab === "歌詞" && (
          <div className="lyrics">
            {lyricsOf(hit).map((section) => (
              <section key={section.label}>
                <h3>{section.label}</h3>
                {section.lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </section>
            ))}
            <p className="small mute">{version.copyright}</p>
          </div>
        )}
        {tab === "作品介紹" && (
          <div className="prose">
            <dl className="facts">
              {[
                ["作詞", work.lyricist],
                ["作曲", work.composer],
                ["年份", work.year],
                ["經文出處", work.scripture],
                ["主題", work.themes.join("、")],
                ["這個版本的調", keyText(version.key)],
                ...version.credits,
              ].map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <h2 className="eyebrow">背景說明</h2>
            {work.background.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <h2 className="eyebrow">詮釋說明</h2>
            <p>{work.interpretation ?? "還沒有詮釋說明。"}</p>
            <h2 className="eyebrow">相關的作品</h2>
            {work.related.length === 0 && <p>還沒有相關的作品。</p>}
            <div>
              {work.related.map(workById).map((other) => (
                <a
                  key={other.id}
                  className="row line"
                  href={link({ version: other.versions[0].number })}
                >
                  <span className="row-body">
                    {other.title}
                    <small>{other.subtitle}</small>
                  </span>
                  <Icon name="next" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
