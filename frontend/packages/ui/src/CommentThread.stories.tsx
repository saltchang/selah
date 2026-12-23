import type { Meta, StoryObj } from "@storybook/react-vite";
import { Check, Pencil, Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import {
  CommentThread,
  type CommentThreadProps,
  type ThreadComment,
} from "./CommentThread";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { dark } from "./play";
import { expectFocusTarget, expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const comments: readonly ThreadComment[] = [
  {
    id: "c1",
    author: "Grace Lin",
    meta: text("Grace Church · 2 天前", "Grace Church · 2 days ago"),
    body: text(
      "第 2 節我們降一個全音，讓會眾容易跟著唱。",
      "We sing the second verse a step lower so the congregation can join.",
    ),
  },
  {
    id: "c2",
    author: "Aaron Wu",
    meta: text("Hope Church · 1 週前", "Hope Church · 1 week ago"),
    body: text(
      "這個版本很適合鋼琴與大提琴。",
      "A piano and a cello work well for this version.",
    ),
  },
];

function Thread(props: Readonly<CommentThreadProps>) {
  const [all, setAll] = useState(props.comments);
  return (
    <CommentThread
      {...props}
      comments={all}
      onSubmit={(body: string) =>
        setAll([
          ...all,
          {
            id: `c${all.length + 1}`,
            author: "Esther Chen",
            meta: text("剛剛", "Just now"),
            body,
          },
        ])
      }
    />
  );
}

const meta = {
  component: CommentThread,
  args: {
    "aria-label": text("筆記", "Notes"),
    comments,
    field: {
      label: text("你的筆記", "Your note"),
      description: text(
        "筆記會顯示你的教會。",
        "Your church shows with the note.",
      ),
      errorMessage: text("請先寫下筆記。", "Write a note first."),
    },
    submitLabel: text("送出", "Send"),
    onSubmit: () => undefined,
  },
  render: (args: Readonly<CommentThreadProps>) => (
    <div className="max-w-lg p-1">
      <Thread {...args} />
    </div>
  ),
} satisfies Meta<typeof CommentThread>;

export default meta;
type Story = StoryObj<typeof meta>;

const send = () => screen.getByRole("button", { name: text("送出", "Send") });

export const Default: Story = {};
export const Dark: Story = dark;

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(send());
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({ keys: "[MouseLeft>]", target: send() });
  },
};

export const Disabled: Story = { args: { isDisabled: true } };

export const Invalid: Story = {
  play: async () => {
    const field = screen.getByRole("textbox", {
      name: text("你的筆記", "Your note"),
    });
    await userEvent.type(field, "   ");
    await userEvent.click(send());
    await expect(field).toBeInvalid();
    await expect(field).toHaveAccessibleDescription(
      new RegExp(text("請先寫下筆記。", "Write a note first\\."), "u"),
    );
  },
};

// Only the keyboard writes and sends a note. The new note is the last of the thread, which is a live region, so a
// screen reader reads it.
export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    const field = screen.getByRole("textbox", {
      name: text("你的筆記", "Your note"),
    });
    await expect(field).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard(
      text("橋段還需要一個小節。", "The bridge needs one more bar."),
    );
    await userEvent.tab();
    await expect(send()).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    const log = screen.getByRole("log", { name: text("筆記", "Notes") });
    await waitFor(() =>
      expect(within(log).getAllByRole("listitem")).toHaveLength(3),
    );
    await expect(within(log).getAllByRole("listitem").at(-1)).toHaveTextContent(
      text("橋段還需要一個小節。", "The bridge needs one more bar."),
    );
    await expect(field).toHaveValue("");
  },
};

// Regression for issue #159: the field could only follow the comments, a change of the report had no row of its own,
// and the submit button took no icon, variant or hint.
export const FieldAtStart: Story = {
  args: {
    fieldPosition: "start",
    submitLabel: text("新增筆記", "Add note"),
    submitVariant: "secondary",
    submitIcon: Plus,
    submitHint: text("按 ⌘/Ctrl + Enter 送出", "⌘/Ctrl + Enter to send"),
    comments: [
      {
        id: "r2",
        icon: RotateCcw,
        tone: "gold",
        text: text(
          "Grace Lin 重新開啟了回報。",
          "Grace Lin reopened the report.",
        ),
        meta: text("1 小時前", "1 hour ago"),
      },
      {
        id: "r1",
        icon: Check,
        tone: "success",
        text: text("Aaron Wu 關閉了回報。", "Aaron Wu closed the report."),
        meta: text("2 天前", "2 days ago"),
      },
      ...comments,
    ],
  },
  play: async () => {
    const field = screen.getByRole("textbox", {
      name: text("你的筆記", "Your note"),
    });
    const log = screen.getByRole("log", { name: text("筆記", "Notes") });
    await expect(
      field.compareDocumentPosition(log) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const event = screen.getByText(
      text("Aaron Wu 關閉了回報。", "Aaron Wu closed the report."),
    );
    await expectMeasures(() => event, { fontSize: "fs-2xs", color: "ink" });
    await expectMeasures(() => screen.getByText(text("2 天前", "2 days ago")), {
      fontSize: 12,
      color: "ink-mute",
    });
    const item = within(log).getAllByRole("listitem")[1] ?? log;
    await expectMeasures(() => item, { gap: 12 });
    await expect(getComputedStyle(item).paddingTop).toBe("10px");
    await expectMeasures(() => item.firstElementChild ?? item, {
      width: 24,
      height: 24,
      color: "success",
    });
    const hint = screen.getByText(
      text("按 ⌘/Ctrl + Enter 送出", "⌘/Ctrl + Enter to send"),
    );
    await expectMeasures(() => hint, { fontSize: 12, color: "ink-mute" });
    const add = screen.getByRole("button", {
      name: text("新增筆記", "Add note"),
    });
    await expect(add.querySelector("svg")).toBeVisible();
    await expect(hint.getBoundingClientRect().right).toBeLessThan(
      add.getBoundingClientRect().left,
    );
    await userEvent.type(
      field,
      text("已修正第 2 節。", "Fixed the second verse."),
    );
    await userEvent.keyboard("{Enter}");
    await expect(within(log).getAllByRole("listitem")).toHaveLength(4);
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() =>
      expect(within(log).getAllByRole("listitem")).toHaveLength(5),
    );
  },
};
export const FieldAtStartDark: Story = { ...FieldAtStart, ...dark };

// Regression for issue #159: a comment had no place for the buttons that edit or delete it.
export const WithActions: Story = {
  args: {
    comments: comments.map((comment) => ({
      ...comment,
      actions: (
        <Button variant="ghost">
          <>
            <Icon icon={Pencil} size="xsmall" />
            {text("編輯", "Edit")}
          </>
        </Button>
      ),
    })),
  },
  play: async () => {
    const [edit] = screen.getAllByRole("button", {
      name: text("編輯", "Edit"),
    });
    if (edit === undefined) throw new Error("no Edit button");
    await expectMeasures(() => edit, {
      height: 44,
      fontSize: "fs-xs",
      color: "ink-mute",
      paddingInline: 6,
    });
    await expectMeasures(() => edit.parentElement ?? edit, { gap: 12 });
  },
};
export const WithActionsDark: Story = { ...WithActions, ...dark };
