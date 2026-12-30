import { useRef, useState } from "react";
import "../../base.css";
import "../plan.css";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import ScoreSheet from "../../components/ScoreSheet";
import { find, keyText, langs, scoreTypes } from "../../data";
import { param, usePages, useRecents } from "../../lib";
import InfoSheet from "../components/InfoSheet";
import VersionSheet from "../components/VersionSheet";

export default function ReaderPage() {
  const hit = find(param("version"));
  const { work, version } = hit;
  useRecents("library-score-first", version.number);
  const [type, setType] = useState(version.scores[0]);
  const [dark, setDark] = useState(false);
  const { page, go } = usePages(version.pages);
  const versions = useRef<HTMLDialogElement>(null);
  const info = useRef<HTMLDialogElement>(null);
  return (
    <main className={`stage ${dark ? "stage-dark" : ""}`}>
      <header className="stage-bar reader-bar">
        <Button
          pz="close"
          look="icon"
          label="關閉樂譜"
          href={
            sessionStorage.getItem("library-score-first.list") ?? "home.html"
          }
        >
          <Icon name="close" />
        </Button>
        <div className="stage-title">
          <h1>{work.title}</h1>
          <p className="small mute">
            {keyText(version.key)} · {langs[version.lang]} · 編號{" "}
            {version.number}
          </p>
        </div>
        <Button
          pz="versions"
          look="icon"
          label="其他版本"
          onClick={() => versions.current?.showModal()}
        >
          <Icon name="layers" />
        </Button>
        <Button
          pz="info"
          look="icon"
          label="資訊與歌詞"
          onClick={() => info.current?.showModal()}
        >
          <Icon name="info" />
        </Button>
        <Button
          pz="dark"
          look="icon"
          label="深色"
          pressed={dark}
          onClick={() => setDark(!dark)}
        >
          <Icon name="moon" />
        </Button>
      </header>
      <div className="stage-paper">
        <ScoreSheet hit={hit} type={type} page={page} />
        <button
          type="button"
          className="stage-tap"
          aria-label="上一頁"
          disabled={page === 1}
          onClick={() => go(-1)}
        />
        <button
          type="button"
          className="stage-tap"
          aria-label="下一頁"
          disabled={page === version.pages}
          onClick={() => go(1)}
        />
      </div>
      <footer className="stage-bar reader-foot">
        <div className="chips">
          {version.scores.map((id) => (
            <Chip key={id} pz={id} on={id === type} onClick={() => setType(id)}>
              {scoreTypes[id]}
            </Chip>
          ))}
        </div>
        <span className="mono small">
          {page} / {version.pages}
        </span>
      </footer>
      <VersionSheet hit={hit} dialog={versions} />
      <InfoSheet hit={hit} dialog={info} />
    </main>
  );
}
