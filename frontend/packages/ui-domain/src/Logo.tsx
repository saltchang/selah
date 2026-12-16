export type LogoProps = Readonly<{
  /**
   * - `mark`: the mark alone, such as in a narrow header.
   * - `wordmark`: the mark with the name SELAH.
   * @default 'wordmark'
   */
  variant?: "mark" | "wordmark";
}>;

// A stylized quarter rest. It uses the current text color, so the screen sets its color.
function Mark() {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
      className="size-7 shrink-0"
    >
      <g
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11 5 C 18 8, 14 14, 19 14 C 14 14, 22 18, 16 22 C 22 22, 18 27, 12 27" />
        <circle cx="16" cy="16" r="1.6" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

export function Logo({ variant = "wordmark" }: LogoProps) {
  if (variant === "mark")
    return (
      <span className="inline-flex">
        <Mark />
        <span className="sr-only">Selah</span>
      </span>
    );
  return (
    <span className="inline-flex items-center gap-2.5 font-sans text-fs-md font-medium tracking-widest uppercase">
      <Mark />
      Selah
    </span>
  );
}
