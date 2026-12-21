import { Link } from "react-aria-components";
import type { Content } from "./content";

export type CardProps = Readonly<{ children: Content }> &
  (
    | Readonly<{
        /** `static`: a container without interaction. @default 'static' */
        variant?: "static";
      }>
    | Readonly<{
        /** `pressable`: the whole card is a link to `href`. Put no other link or button in it. */
        variant: "pressable";
        href: string;
        isDisabled?: boolean;
      }>
  );

/** A card. A `pressable` card navigates through the RouterProvider of React Aria Components. */
export function Card(props: Readonly<CardProps>) {
  if (props.variant !== "pressable")
    return <div className="selah-card">{props.children}</div>;
  const { variant, ...link } = props;
  return <Link {...link} className="selah-card" data-variant={variant} />;
}
