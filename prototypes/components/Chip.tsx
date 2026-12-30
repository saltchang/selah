import type { ReactNode } from "react";

type Props = {
  pz: string;
  href?: string;
  on?: boolean;
  dashed?: boolean;
  count?: number;
  popoverTarget?: string;
  onClick?: () => void;
  children: ReactNode;
};

export default function Chip({
  pz,
  href,
  on,
  dashed,
  count,
  children,
  ...rest
}: Props) {
  const shared = {
    className: `chip ${on ? "chip-on" : ""} ${dashed ? "chip-dashed" : ""}`,
  };
  const body = (
    <>
      {children}
      {count !== undefined && <span className="mono faint">{count}</span>}
    </>
  );
  if (href)
    return (
      <a data-pz={`Chip.${pz}`} {...shared} href={href}>
        {body}
      </a>
    );
  return (
    <button
      data-pz={`Chip.${pz}`}
      type="button"
      {...shared}
      aria-pressed={on}
      {...rest}
    >
      {body}
    </button>
  );
}
