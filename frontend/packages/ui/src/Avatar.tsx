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
    return (
      <img
        src={src}
        alt={name}
        className="size-9 shrink-0 rounded-full border border-line object-cover"
      />
    );
  return (
    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-paper-soft font-sans text-fs-xs font-semibold text-ink-soft">
      <span aria-hidden>{firstCharacter(name)}</span>
      <span className="sr-only">{name}</span>
    </span>
  );
}
