// Based on starters/tailwind/src/Toast.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only; no view transition, because it needs a CSS file and a style prop.
import { X } from "lucide-react";
import {
  Text,
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as AriaToastContent,
  UNSTABLE_ToastQueue as AriaToastQueue,
  UNSTABLE_ToastRegion as AriaToastRegion,
  type QueuedToast,
} from "react-aria-components";
import { Button } from "./Button";
import { Icon } from "./Icon";

export type ToastContent = Readonly<{
  /** The message, which screen readers read when the toast appears. */
  title: string;
  description?: string;
}>;

// The type leaves out the toast's timer, a class with methods, so the render function's parameter is readonly. React
// Aria Components still reads the timer from the object.
type ToastRenderProps = Readonly<{
  toast: Readonly<Omit<QueuedToast<ToastContent>, "timer">>;
}>;

const queue = new AriaToastQueue<ToastContent>();

/**
 * Shows a toast in the ToastRegion and returns a function that closes it. Without `timeout`, the toast stays until the
 * member closes it. Give a timeout of at least 5,000 ms, so the member has time to read the toast.
 */
export const showToast = (
  content: ToastContent,
  options?: Readonly<{ timeout?: number }>,
): (() => void) => {
  const key = queue.add(content, options);
  return () => queue.close(key);
};

/** Closes every toast. */
export const clearToasts = (): void => queue.clear();

/**
 * Shows the toasts at the bottom of the screen. Screen readers read each toast as it appears, and focus stays where it
 * is. F6 moves focus to the toasts. Render one ToastRegion at the root of the client.
 */
export function ToastRegion() {
  return (
    <AriaToastRegion
      queue={queue}
      className="fixed inset-x-4 bottom-4 flex flex-col-reverse gap-2 rounded-md outline-focus outline-offset-2 focus-visible:outline-2 sm:left-auto sm:w-96 forced-colors:outline-[Highlight]"
    >
      {({ toast }: ToastRenderProps) => (
        <AriaToast
          toast={toast}
          className="flex items-center gap-3 rounded-md border border-line bg-card py-1 ps-4 pe-1 font-sans text-ink-soft shadow-popover outline-focus outline-offset-2 focus-visible:outline-2 forced-colors:bg-[Canvas] forced-colors:outline-[Highlight]"
        >
          <span
            aria-hidden
            className="size-1.5 shrink-0 rounded-full bg-gold"
          />
          <AriaToastContent className="flex min-w-0 flex-1 flex-col py-2">
            <Text slot="title" className="text-fs-2xs">
              {toast.content.title}
            </Text>
            {toast.content.description === undefined ? null : (
              <Text slot="description" className="text-fs-3xs text-ink-mute">
                {toast.content.description}
              </Text>
            )}
          </AriaToastContent>
          <Button variant="icon" slot="close">
            <Icon icon={X} />
          </Button>
        </AriaToast>
      )}
    </AriaToastRegion>
  );
}
