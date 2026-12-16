export type KbdProps = Readonly<{
  /** The key, such as `/` or `Esc`. */
  children: string;
}>;

export function Kbd({ children }: KbdProps) {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded-sm border border-ink-faint bg-card px-1.5 py-0.5 font-mono text-fs-3xs leading-none text-ink-mute">
      {children}
    </kbd>
  );
}
