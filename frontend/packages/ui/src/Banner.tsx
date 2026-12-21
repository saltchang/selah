import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { ReactElement } from "react";
import { Icon } from "./Icon";

export type BannerProps = Readonly<{
  /** The message. */
  children: string | Readonly<ReactElement>;
  /**
   * - `info`: a state the member should know, such as editing or being offline.
   * - `warning`: a caution before the member acts, such as an interpretation that may be wrong.
   * - `danger`: an error that stops the member, which screen readers read at once.
   * @default 'info'
   */
  tone?: "info" | "warning" | "danger";
}>;

const glyphs = { info: Info, warning: TriangleAlert, danger: CircleAlert };

/** A message that stays at the top of a screen or in a section. Each tone has its own icon, so color is not the only cue. */
export function Banner({ children, tone = "info" }: BannerProps) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className="selah-banner"
      data-tone={tone}
    >
      <span className="selah-banner-icon">
        <Icon icon={glyphs[tone]} />
      </span>
      <div className="selah-banner-message">{children}</div>
    </div>
  );
}
