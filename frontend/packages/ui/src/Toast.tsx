// Based on starters/tailwind/src/Toast.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only; no view transition, because it needs a style prop.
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
    <AriaToastRegion queue={queue} className="selah-toast-region">
      {({ toast }: ToastRenderProps) => (
        <AriaToast toast={toast} className="selah-toast">
          <span aria-hidden className="selah-toast-dot" />
          <AriaToastContent className="selah-toast-content">
            <Text slot="title" className="selah-toast-title">
              {toast.content.title}
            </Text>
            {toast.content.description === undefined ? null : (
              <Text slot="description" className="selah-toast-description">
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
