import { tv } from "tailwind-variants";
import { Icon, type IconProps } from "./Icon";

export type ThumbnailProps = Readonly<{
  /** A Lucide icon component, such as `Music` from `lucide-react`. */
  icon: IconProps["icon"];
  /** The name a screen reader reads. Without it, the thumbnail is decorative. */
  label?: string;
  /** @default 'square' */
  shape?: "square" | "circle";
  /**
   * The color of the icon and its background.
   * @default 'ink'
   */
  tone?: "ink" | "gold" | "neutral";
}>;

const thumbnail = tv({
  base: "inline-flex size-hit-min shrink-0 items-center justify-center",
  variants: {
    shape: { square: "rounded-md", circle: "rounded-full" },
    tone: {
      ink: "bg-pressed text-ink-soft",
      gold: "bg-selected text-gold",
      neutral: "bg-paper-soft text-ink-mute",
    },
  },
  defaultVariants: { shape: "square", tone: "ink" },
});

export function Thumbnail({ icon, label, shape, tone }: ThumbnailProps) {
  return (
    <span className={thumbnail({ shape, tone })}>
      <Icon icon={icon} label={label} />
    </span>
  );
}
