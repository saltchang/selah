import { useState } from "react";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import Mark from "../../components/Mark";
import { byLang, langs, type Version, type Work } from "../../data";
import VersionRow from "./VersionRow";

type Props = {
  work: Work;
  versions: Version[];
  q: string;
  defaultOpen: boolean;
  link: (values: Record<string, string | number>) => string;
};

export default function ResultCard({
  work,
  versions,
  q,
  defaultOpen,
  link,
}: Props) {
  const groups = byLang(versions);
  const [lang, setLang] = useState(groups[0].lang);
  const [open, setOpen] = useState(defaultOpen);
  const shown = groups.find((group) => group.lang === lang) ?? groups[0];
  return (
    <article data-pz="ResultCard" className="card">
      <div className="card-head">
        <h3>
          <a className="card-link" href={link({ work: work.id })}>
            <Mark text={work.title} q={q} />
          </a>
          <small>{work.subtitle}</small>
        </h3>
        <p className="small mute">
          <Mark text={work.lyricist} q={q} />
          {work.composer !== work.lyricist && (
            <>
              {" · "}
              <Mark text={work.composer} q={q} />
            </>
          )}
          {" · "}
          {work.year} · {work.scripture}
        </p>
        <p className="small mute">
          主題：
          <Mark text={work.themes.join("、")} q={q} />
        </p>
        <div className="card-langs">
          <div className="chips">
            {groups.map((group) => (
              <Chip
                key={group.lang}
                pz="lang"
                on={open && group.lang === shown.lang}
                count={group.versions.length}
                onClick={() => {
                  setLang(group.lang);
                  setOpen(true);
                }}
              >
                {langs[group.lang]}
              </Chip>
            ))}
          </div>
          <Button pz="toggle" look="plain" onClick={() => setOpen(!open)}>
            {open ? "收合" : "展開"}
          </Button>
        </div>
      </div>
      {open && (
        <div className="card-versions">
          {shown.versions.map((version) => (
            <VersionRow
              key={version.number}
              version={version}
              href={link({ work: work.id, version: version.number })}
            />
          ))}
        </div>
      )}
    </article>
  );
}
