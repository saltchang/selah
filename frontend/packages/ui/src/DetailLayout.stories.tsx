import type { Meta, StoryObj } from "@storybook/react-vite";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { expect, fn, screen, spyOn, userEvent, waitFor } from "storybook/test";
import { Breadcrumb, Breadcrumbs } from "./Breadcrumbs";
import { Button } from "./Button";
import { DetailLayout, type DetailLayoutProps } from "./DetailLayout";
import { Icon } from "./Icon";
import { dark, expectHidden } from "./play";
import { expectFocusTarget, type Find, tabTo } from "./storyChecks";
import { TextField } from "./TextField";

const onBack = fn();

type WorkProps = Readonly<{
  presentation: DetailLayoutProps["presentation"];
  isEditing?: boolean;
  isOpen?: boolean;
}>;

type RecordProps = Readonly<{
  isEditing: boolean;
  title: string;
  saved: string;
  onTitleChange: (title: string) => void;
}>;

function Record({ isEditing, title, saved, onTitleChange }: RecordProps) {
  return (
    <article className="flex flex-col gap-3 p-6">
      {isEditing ? (
        <TextField label="標題" value={title} onChange={onTitleChange} />
      ) : (
        <h1 className="text-fs-3xl font-semibold">{saved}</h1>
      )}
      <p className="text-fs-sm text-ink-soft">
        John Newton 作詞，1779 年出版。
      </p>
    </article>
  );
}

// The story plays the screen: it owns the record, the edit state and whether the panel is open.
function Work({
  presentation,
  isEditing = false,
  isOpen: open = true,
}: WorkProps) {
  const [isOpen, setIsOpen] = useState(open);
  const [editing, setEditing] = useState(isEditing);
  const [saved, setSaved] = useState("奇異恩典");
  const [title, setTitle] = useState(saved);
  const leave = () => {
    setTitle(saved);
    setEditing(false);
  };
  const layout: Omit<DetailLayoutProps, "presentation"> = {
    title: saved,
    bar: {
      back:
        presentation === "page"
          ? { label: "返回", onPress: onBack }
          : undefined,
      children: (
        <Breadcrumbs>
          <Breadcrumb id="library" href="#library">
            曲庫
          </Breadcrumb>
          <Breadcrumb id="work">{saved}</Breadcrumb>
        </Breadcrumbs>
      ),
      actions: (
        <Button variant="ghost" onPress={() => setEditing(true)}>
          <>
            <Icon icon={Pencil} />
            編輯
          </>
        </Button>
      ),
    },
    edit: editing
      ? {
          status: title === saved ? "沒有修改" : "1 項修改尚未儲存",
          cancelLabel: "取消",
          doneLabel: "完成",
          onDone: () => {
            setSaved(title);
            setEditing(false);
          },
          hasChanges: title !== saved,
          onDiscard: leave,
          discardTitle: "放棄修改？",
          discardMessage: "尚未儲存的修改會消失。",
          discardLabel: "放棄",
          keepLabel: "繼續編輯",
        }
      : undefined,
    children: (
      <Record
        isEditing={editing}
        title={title}
        saved={saved}
        onTitleChange={setTitle}
      />
    ),
  };
  if (presentation === "page")
    return <DetailLayout {...layout} presentation="page" />;
  return (
    <>
      <Button onPress={() => setIsOpen(true)}>開啟作品</Button>
      <DetailLayout
        {...layout}
        presentation="panel"
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        closeLabel="關閉作品"
      />
    </>
  );
}

const meta = {
  component: DetailLayout,
  parameters: { layout: "fullscreen" },
  args: {
    presentation: "page",
    title: "奇異恩典",
    bar: { children: "奇異恩典" },
    children: "奇異恩典",
  },
  render: (args: Readonly<DetailLayoutProps>) => (
    <Work
      presentation={args.presentation}
      isEditing={args.edit !== undefined}
      isOpen={args.presentation === "panel" ? args.isOpen : true}
    />
  ),
} satisfies Meta<typeof DetailLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

const closed = {
  presentation: "panel",
  isOpen: false,
  onOpenChange: fn(),
  closeLabel: "關閉作品",
} as const;

const open = { ...closed, isOpen: true } as const;

// The screen's state replaces the edit that these args pass; the story reads only that one is there.
const editing = {
  edit: {
    status: "",
    cancelLabel: "",
    doneLabel: "",
    onDone: fn(),
    hasChanges: false,
    onDiscard: fn(),
    discardTitle: "",
    discardMessage: "",
    discardLabel: "",
    keepLabel: "",
  },
} as const;

export const Panel: Story = {
  args: open,
};
export const PanelDark: Story = { ...Panel, ...dark };

export const Page: Story = { args: { presentation: "page" } };
export const PageDark: Story = { ...Page, ...dark };

export const PanelEditing: Story = {
  args: { ...open, ...editing },
};
export const PanelEditingDark: Story = { ...PanelEditing, ...dark };
export const PageEditing: Story = {
  args: { presentation: "page", ...editing },
};
export const PageEditingDark: Story = { ...PageEditing, ...dark };

// React Aria moves focus from a removed element back into the panel some frames later, and until then the panel gets no
// key.
const focusLeavesBody = async () =>
  waitFor(() => expect(document.body).not.toHaveFocus());

// The dialog fades out before it leaves the page, so the next question is a new dialog.
const keepEditing = async () => {
  await userEvent.click(screen.getByRole("button", { name: "繼續編輯" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await focusLeavesBody();
};

const changeTitle = async () => {
  await userEvent.click(screen.getByRole("button", { name: "編輯" }));
  await userEvent.type(
    screen.getByRole("textbox", { name: "標題" }),
    "（新版）",
  );
};

export const CancelAsksFirst: Story = {
  tags: ["!dev"],
  args: { presentation: "page" },
  play: async () => {
    await changeTitle();
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    await screen.findByRole("alertdialog", { name: "放棄修改？" });
    await keepEditing();
    await expect(screen.getByRole("textbox", { name: "標題" })).toHaveValue(
      "奇異恩典（新版）",
    );
    await userEvent.click(screen.getByRole("button", { name: "取消" }));
    await userEvent.click(await screen.findByRole("button", { name: "放棄" }));
    await waitFor(async () =>
      expect(
        screen.getByRole("heading", { level: 1, name: "奇異恩典" }),
      ).toBeVisible(),
    );
  },
};

export const ClosePanelAsksFirst: Story = {
  tags: ["!dev"],
  args: open,
  play: async () => {
    await screen.findByRole("dialog", { name: "奇異恩典" });
    await changeTitle();
    await userEvent.click(screen.getByRole("button", { name: "關閉作品" }));
    await screen.findByRole("alertdialog", { name: "放棄修改？" });
    await keepEditing();
    await expect(
      screen.getByRole("dialog", { name: "奇異恩典" }),
    ).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await screen.findByRole("alertdialog", { name: "放棄修改？" });
    await userEvent.click(screen.getByRole("button", { name: "放棄" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "奇異恩典" })).toBeNull(),
    );
  },
};

export const Keyboard: Story = {
  tags: ["!dev"],
  args: closed,
  play: async () => {
    await userEvent.tab();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    const panel = await screen.findByRole("dialog", { name: "奇異恩典" });
    await waitFor(async () => expectHidden("button", "開啟作品"));
    for (const [role, name] of [
      ["link", "曲庫"],
      ["button", "編輯"],
      ["button", "關閉作品"],
    ] as const) {
      await userEvent.tab();
      await expect(screen.getByRole(role, { name })).toHaveFocus();
      await expectFocusTarget();
    }
    await userEvent.tab({ shift: true });
    await userEvent.keyboard("{Enter}");
    await tabTo(() => screen.getByRole("textbox", { name: "標題" }));
    await userEvent.keyboard("{End}！");
    for (const name of ["取消", "完成"]) {
      await userEvent.tab();
      await expect(screen.getByRole("button", { name })).toHaveFocus();
      await expectFocusTarget();
    }
    await userEvent.keyboard("{Enter}");
    await expect(
      screen.getByRole("heading", { level: 1, name: "奇異恩典！" }),
    ).toBeVisible();
    await focusLeavesBody();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(panel).not.toBeInTheDocument());
    await waitFor(async () =>
      expect(screen.getByRole("button", { name: "開啟作品" })).toHaveFocus(),
    );
  },
};

// The left edge of the panel on each frame, until `until` is true or 30 frames pass.
const edges = async (
  panel: Find,
  until: () => boolean,
): Promise<readonly number[]> => {
  const lefts: number[] = [];
  for (let frame = 0; frame < 30 && !until(); frame += 1) {
    lefts.push(panel().getBoundingClientRect().left);
    await new Promise(requestAnimationFrame);
  }
  return lefts;
};

// The story reports reduced motion to React Aria Components, which reads it with matchMedia when the panel opens and
// closes. Chromium's own setting needs the browser's DevTools protocol, which a story cannot reach.
export const ReducedMotion: Story = {
  tags: ["!dev"],
  args: closed,
  beforeEach: () => {
    const real = window.matchMedia.bind(window);
    const spy = spyOn(window, "matchMedia").mockImplementation((query) =>
      query === "(prefers-reduced-motion: reduce)"
        ? Object.create(real(query), { matches: { value: true } })
        : real(query),
    );
    return () => spy.mockRestore();
  },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "開啟作品" }));
    const panel = await screen.findByRole("dialog", { name: "奇異恩典" });
    const opening = await edges(
      () => panel,
      () => false,
    );
    await expect(new Set(opening).size, "the panel moves as it opens").toBe(1);
    await userEvent.keyboard("{Escape}");
    const closing = await edges(
      () => panel,
      () => !panel.isConnected,
    );
    await expect(
      new Set(closing).size,
      "the panel moves as it closes",
    ).toBeLessThanOrEqual(1);
    await waitFor(() => expect(panel).not.toBeInTheDocument());
  },
};
