import type { ReactNode } from "react";

type Props = {
  pz: string;
  href?: string;
  look?: "primary" | "plain" | "icon";
  label?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
};

export default function Button({
  pz,
  href,
  look,
  label,
  pressed,
  ...rest
}: Props) {
  const shared = {
    className: `btn ${look ? `btn-${look}` : ""}`,
    "aria-label": label,
  };
  if (href)
    return <a data-pz={`Button.${pz}`} {...shared} href={href} {...rest} />;
  return (
    <button
      data-pz={`Button.${pz}`}
      type="button"
      {...shared}
      aria-pressed={pressed}
      {...rest}
    />
  );
}
