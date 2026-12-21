export type KbdProps = Readonly<{
  /** The key, such as `/` or `Esc`. */
  children: string;
}>;

export function Kbd({ children }: KbdProps) {
  return <kbd className="selah-kbd">{children}</kbd>;
}
