import { useState } from "react";
import "../../base.css";
import "../plan.css";
import AccountMenu from "../../components/AccountMenu";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import KeyTile from "../../components/KeyTile";
import { langs } from "../../data";
import { url, useRecents } from "../../lib";
import SearchBox from "../components/SearchBox";

const quick = [
  { facet: "theme", value: "安息", text: "主題 · 安息" },
  { facet: "lang", value: "zh", text: "語言 · 中文" },
  { facet: "key", value: "G", text: "調 · G" },
  { facet: "score", value: "staff", text: "譜種 · 五線譜" },
];

export default function HomePage() {
  const recents = useRecents("library-side-panel");
  const [chosen, setChosen] = useState<string[]>([]);
  const picked = quick.filter(({ facet }) => chosen.includes(facet));
  const filters = Object.fromEntries(
    picked.map(({ facet, value }) => [facet, value]),
  );
  return (
    <div className="home">
      <header className="topbar">
        <span className="wordmark">SELAH</span>
        <AccountMenu />
      </header>
      <main>
        <blockquote className="verse">
          <p>我的心默默無聲，專等候神。</p>
          <cite>詩篇 62:1</cite>
        </blockquote>
        <SearchBox
          q=""
          onSubmit={(q) => location.assign(url("search", { q }))}
        />
        <div className="chips home-quick">
          {quick.map(({ facet, text }) => (
            <Chip
              key={facet}
              pz={facet}
              dashed
              on={chosen.includes(facet)}
              onClick={() =>
                setChosen(
                  chosen.includes(facet)
                    ? chosen.filter((x) => x !== facet)
                    : [...chosen, facet],
                )
              }
            >
              {text}
            </Chip>
          ))}
        </div>
        <div className="home-go">
          <Button pz="browse" look="plain" href={url("search", filters)}>
            {picked.length > 0 ? `用 ${picked.length} 個條件搜尋` : "所有作品"}
          </Button>
        </div>
        <section className="home-recents">
          <h2 className="eyebrow">最近開過的版本</h2>
          <ul>
            {recents.map(({ work, version, when }) => (
              <li key={version.number}>
                <a
                  className="row"
                  href={url("version", { version: version.number })}
                >
                  <KeyTile value={version.key} />
                  <span className="row-body">
                    {work.title}
                    <small>
                      編號 {version.number} · {langs[version.lang]}
                    </small>
                  </span>
                  <small className="mute">{when}</small>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
