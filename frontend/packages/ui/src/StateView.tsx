import { CircleAlert, CircleCheck, Hourglass, Inbox } from "lucide-react";
import type { ReactElement } from "react";
import type { Content } from "./content";
import { Icon } from "./Icon";

export type StateViewProps = Readonly<{
  /**
   * - `loading`: the section waits for its data.
   * - `empty`: the section has no data, such as a search without results.
   * - `error`: the section could not load, which screen readers read at once.
   * - `done`: the member finished a task, such as sending a report.
   */
  state: "loading" | "empty" | "error" | "done";
  /**
   * - `section`: a small state in the middle of a section or a card.
   * - `row`: a dashed row with the icon before the text, in place of a short list, such as the songs of a new album.
   * - `page`: a large state in the middle of a page, such as a search without results.
   * @default 'section'
   */
  variant?: "section" | "row" | "page";
  /** An Icon or a Logo in place of the icon of the state. The state view sets its size. */
  icon?: Readonly<ReactElement>;
  /** One line that says the state, such as "No reports match the filters." */
  title: string;
  /** What the member can do next. */
  description?: string;
  /** The Buttons for the next step, such as trying again. */
  action?: Content;
}>;

const glyphs = {
  loading: Hourglass,
  empty: Inbox,
  error: CircleAlert,
  done: CircleCheck,
};

/** The loading, empty, error or done state of a section, in place of its content. */
export function StateView({
  state,
  variant = "section",
  icon,
  title,
  description,
  action,
}: StateViewProps) {
  return (
    <div
      role={state === "error" ? "alert" : "status"}
      className="selah-state-view"
      data-state={state}
      data-variant={variant}
    >
      <span className="selah-state-view-icon">
        {icon ?? <Icon icon={glyphs[state]} />}
      </span>
      <div className="selah-state-view-text">
        <p className="selah-state-view-title">{title}</p>
        {description === undefined ? null : (
          <p className="selah-state-view-description">{description}</p>
        )}
      </div>
      {action === undefined ? null : (
        <div className="selah-state-view-action">{action}</div>
      )}
    </div>
  );
}
