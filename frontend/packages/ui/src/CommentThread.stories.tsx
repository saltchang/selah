import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import {
  CommentThread,
  type CommentThreadProps,
  type ThreadComment,
} from "./CommentThread";
import { dark } from "./play";
import { expectFocusTarget } from "./storyChecks";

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

// The screen owns the comments and adds a new one, as a screen of the client does.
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
    await userEvent.click(send());
    const field = screen.getByRole("textbox", { name: "Your note" });
    await expect(field).toBeInvalid();
    await expect(field).toHaveAccessibleDescription(/Write a note first\./);
  },
};

// Only the keyboard writes and sends a note. The new note is the last of the thread, which is a live region, so a
// screen reader reads it.
export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    const field = screen.getByRole("textbox", { name: "Your note" });
    await expect(field).toHaveFocus();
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
