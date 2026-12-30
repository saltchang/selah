import type { RefObject } from "react";
import Button from "../../components/Button";
import Icon from "../../components/Icon";
import { keyText, langs, lyricsOf, type Hit } from "../../data";
import { url } from "../../lib";

type Props = { hit: Hit; dialog: RefObject<HTMLDialogElement | null> };

export default function InfoSheet({ hit, dialog }: Props) {
  const { work, version } = hit;
  return (
    <dialog
      data-pz="InfoSheet"
      ref={dialog}
      className="sheet-dialog"
      aria-labelledby="info-title"
      onClick={(event) =>
        event.target === dialog.current && dialog.current.close()
      }
    >
      <div className="sheet-body">
        <div className="sheet-head">
          <h1 id="info-title">{work.title}</h1>
          <Button
            pz="close"
            look="icon"
            label="關閉"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </Button>
        </div>
        <dl className="facts">
          {[
            ["編號", version.number],
            ["語言", langs[version.lang]],
            ["調", keyText(version.key)],
            ["拍號", version.meter],
            ["速度", `${version.bpm} BPM`],
            ["作詞", work.lyricist],
            ["作曲", work.composer],
            ...version.credits,
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <Button pz="work" href={url("work", { work: work.id })}>
          作品的背景與經文
        </Button>
        <div className="lyrics">
          {lyricsOf(hit).map((section) => (
            <section key={section.label}>
              <h3>{section.label}</h3>
              {section.lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </section>
          ))}
        </div>
        <p className="small mute">{version.copyright}</p>
      </div>
    </dialog>
  );
}
