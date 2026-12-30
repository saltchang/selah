import type { RefObject } from "react";
import Button from "../../components/Button";
import Icon from "../../components/Icon";
import type { Hit } from "../../data";
import VersionLine from "./VersionLine";

type Props = { hit: Hit; dialog: RefObject<HTMLDialogElement | null> };

export default function VersionSheet({ hit, dialog }: Props) {
  const others = hit.work.versions.filter(
    (x) => x.number !== hit.version.number,
  );
  return (
    <dialog
      data-pz="VersionSheet"
      ref={dialog}
      className="sheet-dialog"
      aria-labelledby="versions-title"
      onClick={(event) =>
        event.target === dialog.current && dialog.current.close()
      }
    >
      <div className="sheet-body">
        <div className="sheet-head">
          <h1 id="versions-title">其他版本</h1>
          <Button
            pz="close"
            look="icon"
            label="關閉"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </Button>
        </div>
        <div>
          {others.map((version) => (
            <VersionLine key={version.number} version={version} />
          ))}
          {others.length === 0 && (
            <p className="mute">這件作品只有這個版本。</p>
          )}
        </div>
      </div>
    </dialog>
  );
}
