import { ChevronLeft } from "lucide-react";
import { Button } from "./Button";
import type { Content } from "./content";
import { Icon } from "./Icon";

export type PageBarProps = Readonly<{
  /** Where the member is, such as Breadcrumbs or the title of the screen. */
  children: Content;
  /** The back button. Without it, the bar has none. */
  back?: Readonly<{ label: string; onPress: () => void }>;
  /** Buttons at the end of the bar, such as share and edit. */
  actions?: Content;
}>;

/** The bar at the top of a screen: back, where the member is, and the screen's actions. It stays at the top on scroll. */
export function PageBar({ children, back, actions }: PageBarProps) {
  return (
    <div className="selah-page-bar">
      {back === undefined ? null : (
        <Button variant="icon" aria-label={back.label} onPress={back.onPress}>
          <Icon icon={ChevronLeft} />
        </Button>
      )}
      <div className="selah-page-bar-location">{children}</div>
      {actions === undefined ? null : (
        <div className="selah-page-bar-actions">{actions}</div>
      )}
    </div>
  );
}
