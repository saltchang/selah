import "../../base.css";
import "../plan.css";
import Button from "../../components/Button";
import Icon from "../../components/Icon";
import { workById } from "../../data";
import { param, url } from "../../lib";
import VersionLine from "../components/VersionLine";

export default function WorkPage() {
  const work = workById(param("work"));
  return (
    <div>
      <header className="stage-bar">
        <Button
          pz="back"
          look="icon"
          label="返回"
          href={
            sessionStorage.getItem("library-score-first.list") ?? "home.html"
          }
        >
          <Icon name="back" />
        </Button>
      </header>
      <main className="work">
        <div className="work-main">
          <h1>{work.title}</h1>
          <p className="mute">{work.subtitle}</p>
          <div className="prose">
            {work.background.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <h2 className="eyebrow">詮釋說明</h2>
            <p>{work.interpretation ?? "還沒有詮釋說明。"}</p>
          </div>
          <h2 className="eyebrow">版本 {work.versions.length}</h2>
          {work.versions.map((version) => (
            <VersionLine key={version.number} version={version} />
          ))}
        </div>
        <aside>
          <dl className="facts">
            {[
              ["作詞", work.lyricist],
              ["作曲", work.composer],
              ["年份", work.year],
              ["經文出處", work.scripture],
              ["主題", work.themes.join("、")],
            ].map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <h2 className="eyebrow">相關的作品</h2>
          {work.related.map(workById).map((other) => (
            <a
              key={other.id}
              className="row line"
              href={url("work", { work: other.id })}
            >
              <span className="row-body">
                {other.title}
                <small>{other.subtitle}</small>
              </span>
              <Icon name="next" />
            </a>
          ))}
          {work.related.length === 0 && (
            <p className="mute">還沒有相關的作品。</p>
          )}
        </aside>
      </main>
    </div>
  );
}
