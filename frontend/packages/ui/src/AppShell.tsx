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

/** The frame of every screen: the paper background, the top bar and the offline status bar. */
export function AppShell({
  children,
  logo,
  actions,
  offlineMessage,
}: AppShellProps) {
  return (
    <div className="selah-app-shell">
      {offlineMessage === undefined ? null : (
        <div className="selah-app-shell-offline">
          <Banner>{offlineMessage}</Banner>
        </div>
      )}
      {logo === undefined ? null : (
        <header className="selah-app-shell-bar">
          {logo}
          {actions === undefined ? null : (
            <div className="selah-app-shell-actions">{actions}</div>
          )}
        </header>
      )}
      <div className="selah-app-shell-screen">{children}</div>
    </div>
  );
}
