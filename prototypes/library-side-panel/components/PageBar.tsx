import type { ReactNode } from "react";
import Button from "../../components/Button";
import Icon from "../../components/Icon";

type Props = { back: string; trail: [string, string?][]; children?: ReactNode };

export default function PageBar({ back, trail, children }: Props) {
  return (
    <header data-pz="PageBar" className="page-bar">
      <Button pz="back" look="icon" label="返回" href={back}>
        <Icon name="back" />
      </Button>
      <nav aria-label="位置" className="row-body trail">
        {trail.map(([text, href]) =>
          href ? (
            <a key={text} href={href}>
              {text}
            </a>
          ) : (
            <span key={text}>{text}</span>
          ),
        )}
      </nav>
      {children}
    </header>
  );
}
