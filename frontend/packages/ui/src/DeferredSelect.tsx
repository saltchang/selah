import { ChevronDown } from "lucide-react";
import { type ReactElement, Suspense, useId, useState } from "react";
import { Button } from "react-aria-components";
import { Icon } from "./Icon";

export type DeferredSelectProps = Readonly<{
  label: string;
  /** The text of the selected option. */
  value: string;
  /** A lazy component that renders the same Select with `opensOnMount`. */
  children: Readonly<ReactElement>;
}>;

/** A closed Select whose code loads once the member opens it, for a page that seldom needs the options. */
export function DeferredSelect({
  label,
  value,
  children,
}: DeferredSelectProps) {
  const id = useId();
  const [isOpened, setOpened] = useState(false);
  const open = () => setOpened(true);
  const closed = (
    <div className="selah-field">
      <span id={`${id}-label`} className="selah-label">
        {label}
      </span>
      <Button
        className="selah-select-trigger"
        aria-haspopup="listbox"
        aria-labelledby={`${id}-value ${id}-label`}
        onPress={open}
        onKeyDown={({ key }: Readonly<{ key: string }>) => {
          if (key === "ArrowDown" || key === "ArrowUp") open();
        }}
      >
        <span id={`${id}-value`} className="selah-select-value">
          {value}
        </span>
        <Icon icon={ChevronDown} />
      </Button>
    </div>
  );
  return isOpened ? <Suspense fallback={closed}>{children}</Suspense> : closed;
}
