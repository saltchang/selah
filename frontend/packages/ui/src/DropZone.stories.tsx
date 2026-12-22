import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen, spyOn, userEvent, waitFor } from "storybook/test";
import { DropZone, type DropZoneProps } from "./DropZone";
import {
  expectFocusRing,
  expectMeasures,
  expectTarget,
  holdPress,
  hover,
  tabTo,
} from "./storyChecks";

const pdf = new File(["%PDF-1.7"], "奇異恩典-C.pdf", {
  type: "application/pdf",
});

function DropZoneWithFiles({ files: chosen, ...props }: DropZoneProps) {
  const [files, setFiles] = useState(chosen);
  return <DropZone {...props} files={files} onFilesChange={setFiles} />;
}

const meta = {
  component: DropZone,
  render: (args) => <DropZoneWithFiles {...args} />,
  args: {
    label: "把 PDF 拖到這裡",
    chooseLabel: "選擇檔案",
    removeLabel: (name: string) => `移除 ${name}`,
    files: [],
    onFilesChange: fn(),
    acceptedFileTypes: ["application/pdf"],
  },
} satisfies Meta<typeof DropZone>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;
const inline = { args: { variant: "inline", label: "樂譜（PDF）" } } as const;

const zone = (): Element =>
  screen.getByText("把 PDF 拖到這裡").closest(".selah-drop-zone") ??
  document.body;

// Testing Library's fireEvent copies a DataTransfer without its files, so the story dispatches the browser's DragEvent.
const dragPdf = (types: readonly ("dragenter" | "dragover" | "drop")[]) => {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(pdf);
  types.forEach((type) =>
    zone().dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
    ),
  );
};

export const Block: Story = {};
export const BlockDark: Story = { ...Block, ...dark };

export const Inline: Story = inline;
export const InlineDark: Story = { ...inline, ...dark };

export const WithFile: Story = { args: { files: [pdf] } };
export const WithFileDark: Story = { ...WithFile, ...dark };

export const DropTarget: Story = {
  play: async () => {
    dragPdf(["dragenter", "dragover"]);
    await waitFor(() =>
      expect(zone()).toHaveAttribute("data-drop-target", "true"),
    );
  },
};

export const Hover: Story = {
  play: () => hover(() => screen.getByRole("button", { name: "選擇檔案" })),
};

export const Pressed: Story = {
  play: () => holdPress(() => screen.getByRole("button", { name: "選擇檔案" })),
};

export const Disabled: Story = { args: { files: [pdf], isDisabled: true } };

export const Invalid: Story = {
  args: { errorMessage: "選一個 PDF 檔" },
  play: () =>
    expect(
      screen.getByRole("button", { name: "選擇檔案" }),
    ).toHaveAccessibleDescription("選一個 PDF 檔"),
};
export const InvalidDark: Story = { ...Invalid, ...dark };

// React Aria skips a dropped item without a file system entry, which only a real drag has, so the story gives each
// item the entry of a file.
export const Drop: Story = {
  tags: ["!dev"],
  play: async () => {
    const entry = spyOn(
      DataTransferItem.prototype,
      "webkitGetAsEntry",
    ).mockReturnValue({
      isFile: true,
    } as FileSystemEntry);
    dragPdf(["dragenter", "dragover", "drop"]);
    await expect(await screen.findByText("奇異恩典-C.pdf")).toBeVisible();
    entry.mockRestore();
  },
};

// Enter on the button opens the system's file picker; the test stands in for the picker by choosing the file itself.
export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    const choose = () => screen.getByRole("button", { name: "選擇檔案" });
    await tabTo(choose);
    await expectFocusRing(choose);
    await expectTarget(choose);
    const picker =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    if (picker === null) throw new Error("DropZone has no file input");
    const open = spyOn(picker, "click").mockImplementation(() => undefined);
    await userEvent.keyboard("{Enter}");
    await expect(open).toHaveBeenCalledOnce();
    await userEvent.upload(picker, pdf);
    const removeName = { name: "移除 奇異恩典-C.pdf" };
    await screen.findByRole("button", removeName);
    const remove = () => screen.getByRole("button", removeName);
    await tabTo(remove);
    await expectFocusRing(remove);
    await expectTarget(remove);
    await userEvent.keyboard("{Enter}");
    await expect(screen.queryByText("奇異恩典-C.pdf")).toBeNull();
    await expect(choose()).toHaveFocus();
  },
};

// Issue #159: the row has an icon, a label and a description, and it is about 80 px high.
export const WithDescription: Story = {
  args: {
    variant: "inline",
    label: "上傳樂譜",
    description: "PDF，最大 20 MB",
  },
  play: async () => {
    const label = () => screen.getByText("上傳樂譜");
    const zone = () => label().closest(".selah-drop-zone") ?? label();
    await expectMeasures(zone, {
      height: 80,
      borderRadius: 8,
      borderStyle: "dashed",
      borderBottomWidth: 1,
      backgroundColor: "paper",
      paddingInline: 16,
    });
    await expectMeasures(label, {
      fontSize: "fs-xs",
      fontWeight: 500,
      color: "ink",
    });
    await expectMeasures(() => screen.getByText("PDF，最大 20 MB"), {
      fontSize: "fs-2xs",
      color: "ink-mute",
    });
    await expect(
      screen.getByRole("button", { name: "選擇檔案" }),
    ).toHaveAccessibleDescription("PDF，最大 20 MB");
  },
};
export const WithDescriptionDark: Story = {
  ...WithDescription,
  ...dark,
};
