import Icon from "../../components/Icon";
import KeyTile from "../../components/KeyTile";
import { kinds, scoreTypes, type Version } from "../../data";

type Props = { version: Version; href: string; line?: string };

export default function VersionRow({ version, href, line }: Props) {
  return (
    <a data-pz="VersionRow" className="row version-row" href={href}>
      <KeyTile value={version.key} />
      <span className="row-body">
        編號 {version.number}
        <small>
          {kinds[version.kind]} · {version.bpm} BPM · {version.meter} ·{" "}
          {version.scores.map((type) => scoreTypes[type]).join("、")}
        </small>
        {line && <small>「{line}」</small>}
      </span>
      <Icon name="next" />
    </a>
  );
}
