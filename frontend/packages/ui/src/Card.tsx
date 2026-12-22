import { Link } from "react-aria-components";
import type { Content } from "./content";

export type CardProps = Readonly<{
  children: Content;
  /** `none`: the content, such as rows with lines between them, reaches the edges of the card. @default 'md' */
  padding?: "none" | "md";
  /** The background. `paper` is the color of the page. @default 'card' */
  tone?: "card" | "paper";
}> &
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
  const { padding = "md", tone = "card", ...rest } = props;
  const look = {
    className: "selah-card",
    "data-padding": padding,
    "data-tone": tone,
  };
  if (rest.variant !== "pressable") return <div {...look}>{rest.children}</div>;
  const { variant, ...link } = rest;
  return <Link {...link} {...look} data-variant={variant} />;
}
