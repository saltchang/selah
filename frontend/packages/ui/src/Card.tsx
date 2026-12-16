import { Link, type LinkRenderProps } from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Content } from "./content";
import { focusRing } from "./focusRing";

const card = tv({
  extend: focusRing,
  base: "block rounded-sm border border-line bg-card p-4 font-sans text-ink shadow-card",
  variants: {
    pressable: {
      true: "cursor-default transition hover:bg-hover pressed:scale-pressed pressed:bg-pressed motion-reduce:pressed:scale-100 disabled:opacity-50",
    },
  },
});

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
    return <div className={card()}>{props.children}</div>;
  const { variant: _, ...link } = props;
  return (
    <Link
      {...link}
      className={(renderProps: Readonly<LinkRenderProps>) =>
        card({ ...renderProps, pressable: true })
      }
    />
  );
}
