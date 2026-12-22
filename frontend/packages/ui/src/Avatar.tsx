export type AvatarProps = Readonly<{
  /** The member's name. A screen reader reads it, and the avatar shows its first character without a picture. */
  name: string;
  /** The URL of the member's picture. */
  src?: string;
  /** 22, 32, 36 or 40 px. @default 'md' */
  size?: "xs" | "sm" | "md" | "lg";
  /**
   * The colors behind the character. `ink` marks the signed-in member or an author. The others tell the members of a
   * list apart, so give each member the same one on every screen.
   * @default 'neutral'
   */
  tone?:
    | "neutral"
    | "ink"
    | "ember"
    | "slate"
    | "gold"
    | "gold-soft"
    | "ember-soft"
    | "blue-soft"
    | "green-soft";
  /** In a row of avatars, each one covers the edge of the one before it. The border has the color of a card. */
  isStacked?: boolean;
}>;

const firstCharacter = (name: string): string =>
  [...new Intl.Segmenter().segment(name.trim())][0]?.segment ?? "";

export function Avatar({
  name,
  src,
  size = "md",
  tone = "neutral",
  isStacked = false,
}: AvatarProps) {
  const look = {
    className: "selah-avatar",
    "data-size": size,
    "data-tone": tone,
    "data-stacked": isStacked || undefined,
  };
  if (src !== undefined) return <img src={src} alt={name} {...look} />;
  return (
    <span {...look}>
      <span aria-hidden>{firstCharacter(name)}</span>
      <span className="selah-visually-hidden">{name}</span>
    </span>
  );
}
