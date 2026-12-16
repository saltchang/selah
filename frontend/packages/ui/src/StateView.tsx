import { CircleAlert, CircleCheck, Hourglass, Inbox } from "lucide-react";
import type { ReactElement } from "react";
import { tv } from "tailwind-variants";
import { Icon } from "./Icon";

export type StateViewProps = Readonly<{
  /**
   * - `loading`: the section waits for its data.
   * - `empty`: the section has no data, such as a search without results.
   * - `error`: the section could not load, which screen readers read at once.
   * - `done`: the member finished a task, such as sending a report.
   */
  state: "loading" | "empty" | "error" | "done";
  /** One line that says the state, such as "No reports match the filters." */
  title: string;
  /** What the member can do next. */
  description?: string;
  /** A Button for the next step, such as trying again. */
  action?: Readonly<ReactElement>;
}>;

const glyph = tv({
  base: "inline-flex size-12 items-center justify-center rounded-full bg-selected",
  variants: {
    state: {
      loading: "text-ink-mute",
      empty: "text-gold",
      error: "text-danger",
      done: "text-success",
    },
  },
});

const glyphs = {
  loading: Hourglass,
  empty: Inbox,
  error: CircleAlert,
  done: CircleCheck,
};

/** The loading, empty, error or done state of a section, in place of its content. */
export function StateView({
  state,
  title,
  description,
  action,
}: StateViewProps) {
  return (
    <div
      role={state === "error" ? "alert" : "status"}
      className="flex flex-col items-center gap-2 px-6 py-10 text-center font-sans"
    >
      <span className={glyph({ state })}>
        <Icon icon={glyphs[state]} />
      </span>
      <p className="text-fs-xs font-medium text-ink">{title}</p>
      {description === undefined ? null : (
        <p className="text-fs-3xs text-ink-mute">{description}</p>
      )}
      {action === undefined ? null : <div className="mt-2">{action}</div>}
    </div>
  );
}
