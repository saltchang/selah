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

const comments: readonly ThreadComment[] = [
  {
    id: "c1",
    author: "Grace Lin",
    meta: "Grace Church · 2 days ago",
    body: "We sing the second verse a step lower so the congregation can join.",
  },
  {
    id: "c2",
    author: "Aaron Wu",
    meta: "Hope Church · 1 week ago",
    body: "A piano and a cello work well for this version.",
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
            meta: "Just now",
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
    "aria-label": "Notes",
    comments,
    field: {
      label: "Your note",
      description: "Your church shows with the note.",
      errorMessage: "Write a note first.",
    },
    submitLabel: "Send",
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

const send = () => screen.getByRole("button", { name: "Send" });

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
    const field = screen.getByRole("textbox", { name: "Your note" });
    await userEvent.type(field, "   ");
    await userEvent.click(send());
    await expect(field).toBeInvalid();
    await expect(field).toHaveAccessibleDescription(/Write a note first\./);
  },
};

// Only the keyboard writes and sends a note. The new note is the last of the thread, which is a live region, so a
// screen reader reads it.
export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    const field = screen.getByRole("textbox", { name: "Your note" });
    await expect(field).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("The bridge needs one more bar.");
    await userEvent.tab();
    await expect(send()).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    const log = screen.getByRole("log", { name: "Notes" });
    await waitFor(() =>
      expect(within(log).getAllByRole("listitem")).toHaveLength(3),
    );
    await expect(within(log).getAllByRole("listitem").at(-1)).toHaveTextContent(
      "The bridge needs one more bar.",
    );
    await expect(field).toHaveValue("");
  },
};

// Regression for issue #159: the field could only follow the comments, a change of the report had no row of its own,
// and the submit button took no icon, variant or hint.
export const FieldAtStart: Story = {
  args: {
    fieldPosition: "start",
    submitLabel: "Add note",
    submitVariant: "secondary",
    submitIcon: Plus,
    submitHint: "⌘/Ctrl + Enter to send",
    comments: [
      {
        id: "r2",
        icon: RotateCcw,
        tone: "gold",
        text: "Grace Lin reopened the report.",
        meta: "1 hour ago",
      },
      {
        id: "r1",
        icon: Check,
        tone: "success",
        text: "Aaron Wu closed the report.",
        meta: "2 days ago",
      },
      ...comments,
    ],
  },
  play: async () => {
    const field = screen.getByRole("textbox", { name: "Your note" });
    const log = screen.getByRole("log", { name: "Notes" });
    await expect(
      field.compareDocumentPosition(log) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const text = screen.getByText("Aaron Wu closed the report.");
    await expectMeasures(() => text, { fontSize: "fs-2xs", color: "ink" });
    await expectMeasures(() => screen.getByText("2 days ago"), {
      fontSize: 12,
      color: "ink-mute",
    });
    const record = within(log).getAllByRole("listitem")[1] ?? log;
    await expectMeasures(() => record, { gap: 12 });
    await expect(getComputedStyle(record).paddingTop).toBe("10px");
    await expectMeasures(() => record.firstElementChild ?? record, {
      width: 24,
      height: 24,
      color: "success",
    });
    const hint = screen.getByText("⌘/Ctrl + Enter to send");
    await expectMeasures(() => hint, { fontSize: 12, color: "ink-mute" });
    const add = screen.getByRole("button", { name: "Add note" });
    await expect(add.querySelector("svg")).toBeVisible();
    await expect(hint.getBoundingClientRect().right).toBeLessThan(
      add.getBoundingClientRect().left,
    );
    await userEvent.type(field, "Fixed the second verse.");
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
            Edit
          </>
        </Button>
      ),
    })),
  },
  play: async () => {
    const [edit] = screen.getAllByRole("button", { name: "Edit" });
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
