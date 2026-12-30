import { useEffect, useRef, type ReactNode } from "react";
import Button from "../../components/Button";
import Icon from "../../components/Icon";

type Props = {
  label: string;
  back?: string;
  expand: string;
  close: string;
  children: ReactNode;
};

export default function SidePanel({
  label,
  back,
  expand,
  close,
  children,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      data-pz="SidePanel"
      ref={dialog}
      className="side-panel"
      aria-label={label}
      onClose={() => location.assign(close)}
      onClick={(event) =>
        event.target === dialog.current && dialog.current.close()
      }
    >
      <div className="side-panel-inner">
        <div className="side-panel-bar">
          {back && (
            <Button pz="back" look="icon" label="返回作品" href={back}>
              <Icon name="back" />
            </Button>
          )}
          <span className="row-body" />
          <Button pz="expand" look="icon" label="以全頁顯示" href={expand}>
            <Icon name="expand" />
          </Button>
          <Button
            pz="close"
            look="icon"
            label="關閉"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
