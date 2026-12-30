import { useState } from "react";
import "../../base.css";
import "../plan.css";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import ScoreSheet from "../../components/ScoreSheet";
import { find, scoreTypes } from "../../data";
import { param, url, usePages, useRecents } from "../../lib";
import PageBar from "../components/PageBar";

export default function ScorePage() {
  const hit = find(param("version"));
  const { work, version } = hit;
  useRecents("library-side-panel", version.number);
  const [type, setType] = useState(version.scores[0]);
  const { page, go } = usePages(version.pages);
  const back = url("version", { version: version.number });
  return (
    <div>
      <PageBar
        back={back}
        trail={[
          [work.title, url("work", { work: work.id })],
          [`編號 ${version.number}`, back],
          ["樂譜"],
        ]}
      />
      <main className="score-page">
        <div className="score-tools">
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
          <Button
            pz="service"
            look="primary"
            href={url("service", { version: version.number, type })}
          >
            <Icon name="full" />
            服事模式
          </Button>
        </div>
        <ScoreSheet hit={hit} type={type} page={page} />
        <div className="score-pages">
          <Button
            pz="previous"
            look="icon"
            label="上一頁"
            disabled={page === 1}
            onClick={() => go(-1)}
          >
            <Icon name="back" />
          </Button>
          第 {page} 頁，共 {version.pages} 頁
          <Button
            pz="next"
            look="icon"
            label="下一頁"
            disabled={page === version.pages}
            onClick={() => go(1)}
          >
            <Icon name="next" />
          </Button>
        </div>
      </main>
    </div>
  );
}
