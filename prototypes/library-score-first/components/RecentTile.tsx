import ScoreSheet from "../../components/ScoreSheet";
import { keyText, langs, type Hit } from "../../data";
import { url } from "../../lib";

export default function RecentTile({ hit, when }: { hit: Hit; when: string }) {
  const { work, version } = hit;
  return (
    <a
      data-pz="RecentTile"
      className="tile"
      href={url("reader", { version: version.number })}
    >
      <span className="tile-sheet" aria-hidden="true">
        <ScoreSheet hit={hit} type={version.scores[0]} page={1} />
      </span>
      <span className="tile-text">
        {work.title}
        <small>
          {keyText(version.key)} · {langs[version.lang]} · 編號 {version.number}
        </small>
        <small>{when}</small>
      </span>
    </a>
  );
}
