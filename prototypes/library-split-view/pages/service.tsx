import { useState } from "react";
import "../../base.css";
import Button from "../../components/Button";
import Icon from "../../components/Icon";
import ScoreSheet from "../../components/ScoreSheet";
import { find, scoreTypes } from "../../data";
import { param, url, usePages } from "../../lib";

export default function ServicePage() {
  const hit = find(param("version"));
  const { work, version } = hit;
  const type = param("type") ?? version.scores[0];
  const [dark, setDark] = useState(false);
  const { page, go } = usePages(version.pages);
  return (
    <main className={`stage ${dark ? "stage-dark" : ""}`}>
      <header className="stage-bar">
        <Button
          pz="close"
          look="icon"
          label="離開服事模式"
          href={url("library", { version: version.number })}
        >
          <Icon name="close" />
        </Button>
        <div className="stage-title">
          <h1>{work.title}</h1>
          <p className="small mute">{scoreTypes[type]}</p>
        </div>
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
      <p className="stage-bar small mute">
        第 {page} 頁，共 {version.pages} 頁
      </p>
    </main>
  );
}
