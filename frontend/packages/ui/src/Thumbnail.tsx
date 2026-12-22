import { Icon, type IconProps } from "./Icon";

export type ThumbnailProps = Readonly<{
  /** The name a screen reader reads. Without it, the thumbnail is decorative. */
  label?: string;
  /** @default 'square' */
  shape?: "square" | "circle";
  /**
   * 32, 36, 44 or 76 px. `xl` is the cover of an album: 132 px, 156 px from 640 px and 180 px from 768 px.
   * @default 'md'
   */
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  /**
   * The color of the icon and its background. `dashed` has a dashed border, such as an invitation without an answer.
   * @default 'ink'
   */
  tone?: "ink" | "gold" | "neutral" | "dashed";
}> &
  (
    | Readonly<{
        /** A Lucide icon component, such as `Music` from `lucide-react`. */
        icon: IconProps["icon"];
        text?: undefined;
      }>
    | Readonly<{
        icon?: undefined;
        /** One character in place of the icon, such as the first one of an album's title. */
        text: string;
      }>
  );

export function Thumbnail({
  icon,
  text,
  label,
  shape = "square",
  size = "md",
  tone = "ink",
}: ThumbnailProps) {
  return (
    <span
      className="selah-thumbnail"
      data-shape={shape}
      data-size={size}
      data-tone={tone}
    >
      {icon === undefined ? (
        <>
          <span aria-hidden>{text}</span>
          {label === undefined ? null : (
            <span className="selah-visually-hidden">{label}</span>
          )}
        </>
      ) : (
        <Icon icon={icon} label={label} />
      )}
    </span>
  );
}
