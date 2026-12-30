import KeyTile from "../../components/KeyTile";
import { langs } from "../../data";
import { useRecents } from "../../lib";

type Props = { link: (values: Record<string, string | number>) => string };

export default function WelcomePane({ link }: Props) {
  const recents = useRecents("library-split-view");
  return (
    <main data-pz="WelcomePane" className="welcome">
      <blockquote className="verse">
        <p>我的心默默無聲，專等候神。</p>
        <cite>詩篇 62:1</cite>
      </blockquote>
      <section>
        <h2 className="eyebrow">最近開過的版本</h2>
        {recents.map(({ work, version, when }) => (
          <a
            key={version.number}
            className="row line"
            href={link({ version: version.number })}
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
        ))}
      </section>
    </main>
  );
}
