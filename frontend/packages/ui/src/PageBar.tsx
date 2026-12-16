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
    <div className="sticky top-0 z-10 flex min-h-16 items-center gap-2 border-b border-line bg-paper px-2 py-2.5 font-sans sm:px-4">
      {back === undefined ? null : (
        <Button variant="icon" aria-label={back.label} onPress={back.onPress}>
          <Icon icon={ChevronLeft} />
        </Button>
      )}
      <div className="flex min-w-0 flex-1 items-center text-fs-sm text-ink-mute">
        {children}
      </div>
      {actions === undefined ? null : (
        <div className="flex shrink-0 items-center gap-1">{actions}</div>
      )}
    </div>
  );
}
