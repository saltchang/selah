import Icon from "../../components/Icon";
import KeyTile from "../../components/KeyTile";
import Mark from "../../components/Mark";
import { kinds, langs, scoreTypes, type Version } from "../../data";
import { url } from "../../lib";

type Props = { version: Version; line?: string; q?: string };

export default function VersionLine({ version, line, q }: Props) {
  return (
    <a
      data-pz="VersionLine"
      className="row line"
      href={url("reader", { version: version.number })}
    >
      <KeyTile value={version.key} />
      <span className="row-body">
        {langs[version.lang]} · {kinds[version.kind]}
        <small>
          編號 {version.number} · {version.bpm} BPM · {version.meter} ·{" "}
          {version.scores.map((type) => scoreTypes[type]).join("、")}
        </small>
        {line && (
          <small>
            「<Mark text={line} q={q} />」
          </small>
        )}
      </span>
      <Icon name="score" />
    </a>
  );
}
