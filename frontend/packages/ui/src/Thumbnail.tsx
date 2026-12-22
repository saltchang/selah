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

export function Thumbnail({
  icon,
  label,
  shape = "square",
  tone = "ink",
}: ThumbnailProps) {
  return (
    <span className="selah-thumbnail" data-shape={shape} data-tone={tone}>
      <Icon icon={icon} label={label} />
    </span>
  );
}
