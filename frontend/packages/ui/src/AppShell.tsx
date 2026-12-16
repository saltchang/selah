import type { ReactElement } from "react";
import { Banner } from "./Banner";
import type { Content } from "./content";

export type AppShellProps = Readonly<{
  /** The screen. */
  children: Content;
  /**
   * The logo at the start of the top bar, such as Logo of @selah/ui-domain. Without it, the shell has no top bar, as
   * on a screen that shows a DetailLayout as a full page.
   */
  logo?: Readonly<ReactElement>;
  /** Controls at the end of the top bar, such as the button that opens the member's menu. */
  actions?: Content;
  /** The message of the offline status bar. Pass it while the client is offline, and leave it out otherwise. */
  offlineMessage?: string;
}>;

// shortcut: the paper background is the flat paper token without the prototype's dot texture, which needs colors
// with alpha that no token has; add a texture token when the design needs it.
// shortcut: the side padding approximates the shell-pad token, which @selah/tokens does not define yet: 20 px, 36 px
// from 768 px and 56 px from 1,200 px, without the 14 px at 360 px or less.
const PAD = "px-5 md:px-9 xl:px-14";

/** The frame of every screen: the paper background, the top bar and the offline status bar. */
export function AppShell({
  children,
  logo,
  actions,
  offlineMessage,
}: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper font-sans text-fs-md text-ink antialiased">
      {offlineMessage === undefined ? null : (
        <div className={`py-2 ${PAD}`}>
          <Banner>{offlineMessage}</Banner>
        </div>
      )}
      {logo === undefined ? null : (
        <header
          className={`flex min-h-14 items-center justify-between gap-3 py-2 ${PAD}`}
        >
          {logo}
          {actions === undefined ? null : (
            <div className="flex items-center gap-1">{actions}</div>
          )}
        </header>
      )}
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}
