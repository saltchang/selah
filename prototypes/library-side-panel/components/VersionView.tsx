import Button from "../../components/Button";
import Icon from "../../components/Icon";
import { keyText, kinds, langs, lyricsOf, type Hit } from "../../data";
import { url } from "../../lib";

export default function VersionView({ hit }: { hit: Hit }) {
  const { work, version } = hit;
  return (
    <article data-pz="VersionView">
      <header className="detail-head">
        <p className="eyebrow">
          {langs[version.lang]} · {kinds[version.kind]}
        </p>
        <h1>{work.title}</h1>
        <p className="mute">編號 {version.number}</p>
        <dl className="facts">
          {[
            ["調", keyText(version.key)],
            ["拍號", version.meter],
            ["速度", `${version.bpm} BPM`],
            ...version.credits,
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </header>
      <div className="detail-action">
        <Button
          pz="score"
          look="primary"
          href={url("score", { version: version.number })}
        >
          <Icon name="score" />
          打開樂譜
        </Button>
      </div>
      <div className="detail-body lyrics">
        {lyricsOf(hit).map((section) => (
          <section key={section.label}>
            <h3>{section.label}</h3>
            {section.lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </section>
        ))}
        <p className="small mute">{version.copyright}</p>
      </div>
    </article>
  );
}
