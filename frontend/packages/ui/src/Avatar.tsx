// shortcut: one size, 36 px, the size of the prototype; add a size prop when a screen needs another size.
export type AvatarProps = Readonly<{
  /** The member's name. A screen reader reads it, and the avatar shows its first character without a picture. */
  name: string;
  /** The URL of the member's picture. */
  src?: string;
}>;

const firstCharacter = (name: string): string =>
  [...new Intl.Segmenter().segment(name.trim())][0]?.segment ?? "";

export function Avatar({ name, src }: AvatarProps) {
  if (src !== undefined)
    return <img src={src} alt={name} className="selah-avatar" />;
  return (
    <span className="selah-avatar">
      <span aria-hidden>{firstCharacter(name)}</span>
      <span className="selah-visually-hidden">{name}</span>
    </span>
  );
}
