import Mark from "../../components/Mark";
import type { Version, Work } from "../../data";
import { url } from "../../lib";
import VersionLine from "./VersionLine";

type Props = {
  work: Work;
  versions: Version[];
  q: string;
  lines?: Record<number, string>;
};

export default function WorkGroup({ work, versions, q, lines = {} }: Props) {
  return (
    <section data-pz="WorkGroup" className="group">
      <h3>
        <Mark text={work.title} q={q} />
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
        {work.scripture} · <Mark text={work.themes.join("、")} q={q} />
      </p>
      {versions.map((version) => (
        <VersionLine
          key={version.number}
          version={version}
          line={lines[version.number]}
          q={q}
        />
      ))}
      <a className="group-more" href={url("work", { work: work.id })}>
        作品的背景、經文與歌詞
      </a>
    </section>
  );
}
