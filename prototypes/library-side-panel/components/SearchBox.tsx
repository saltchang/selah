import { useState } from "react";
import Mark from "../../components/Mark";
import SearchField from "../../components/SearchField";
import { search } from "../../data";
import { url } from "../../lib";

type Props = { q: string; onSubmit: (q: string) => void };

export default function SearchBox({ q, onSubmit }: Props) {
  const [text, setText] = useState(q);
  const [open, setOpen] = useState(false);
  const found = search(text);
  const rows = [
    ...found.results.slice(0, 3).map(({ work }) => ({
      kind: "作品",
      text: work.title,
      sub: work.subtitle,
      href: url("search", { q: text, work: work.id }),
    })),
    ...found.people.slice(0, 3).map((person) => ({
      kind: "人物",
      text: person.name,
      sub: `${person.count} 首作品`,
      href: url("search", { q: person.name }),
    })),
    ...found.themes.slice(0, 3).map((theme) => ({
      kind: "主題",
      text: theme.name,
      sub: `${theme.count} 首作品`,
      href: url("search", { theme: theme.name }),
    })),
    ...found.lyrics.slice(0, 3).map(({ work, version, line }) => ({
      kind: "歌詞",
      text: line,
      sub: `${work.title} · 編號 ${version.number}`,
      href: url("search", { q: text, work: work.id, version: version.number }),
    })),
  ];
  return (
    <div
      data-pz="SearchBox"
      className="search-box"
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
      onBlur={(event) =>
        !event.currentTarget.contains(event.relatedTarget) && setOpen(false)
      }
    >
      <SearchField
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(value) => {
          setText(value);
          setOpen(true);
        }}
        onSubmit={() => {
          setOpen(false);
          onSubmit(text.trim());
        }}
      />
      {open && text && text !== q && (
        <ul className="suggestions" aria-label="建議">
          {rows.map((row) => (
            <li key={row.kind + row.href + row.text}>
              <a className="row" href={row.href}>
                <span className="suggestion-kind">{row.kind}</span>
                <span className="row-body">
                  <Mark text={row.text} q={text} />
                  <small>{row.sub}</small>
                </span>
              </a>
            </li>
          ))}
          {rows.length === 0 && <li className="mute">沒有「{text}」的建議</li>}
        </ul>
      )}
    </div>
  );
}
