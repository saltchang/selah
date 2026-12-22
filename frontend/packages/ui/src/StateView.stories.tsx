import type { Meta, StoryObj } from "@storybook/react-vite";
import { Disc3, SearchX } from "lucide-react";
import { expect, screen } from "storybook/test";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { StateView } from "./StateView";
import { dark } from "./play";
import { closest, expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: StateView,
  args: {
    state: "loading",
    title: text("正在載入回報", "Loading the reports"),
  },
} satisfies Meta<typeof StateView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};
export const LoadingDark: Story = { ...Loading, ...dark };

export const Empty: Story = {
  args: {
    state: "empty",
    title: text("沒有符合篩選條件的回報。", "No reports match the filters."),
    description: text(
      "變更篩選條件，或顯示所有回報。",
      "Change the filters or show all the reports.",
    ),
  },
};
export const EmptyDark: Story = { ...Empty, ...dark };

export const Error: Story = {
  args: {
    state: "error",
    title: text("無法載入回報。", "The reports could not load."),
    description: text(
      "請檢查連線，再試一次。",
      "Check the connection and try again.",
    ),
    action: (
      <Button variant="secondary">{text("再試一次", "Try again")}</Button>
    ),
  },
};
export const ErrorDark: Story = { ...Error, ...dark };

export const Done: Story = {
  args: {
    state: "done",
    title: text("回報已送出。", "The report is sent."),
    description: text(
      "敬拜團隊會在一週內讀取。",
      "The worship team reads it within a week.",
    ),
  },
};
export const DoneDark: Story = { ...Done, ...dark };

// Regression for issue #159: an empty list of songs was a centered column with the icon of an inbox.
export const Row: Story = {
  args: {
    state: "empty",
    variant: "row",
    icon: <Icon icon={Disc3} />,
    title: text("還沒有歌曲", "No songs yet"),
    description: text(
      "從曲庫把版本加入這張專輯。",
      "Add versions from the library to this album.",
    ),
  },
  play: async () => {
    const title = screen.getByText(text("還沒有歌曲", "No songs yet"));
    const row = closest(() => title, "[role=status]");
    await expectMeasures(row, {
      height: 77,
      gap: 14,
      paddingInline: 18,
      borderStyle: "dashed",
      borderColor: "line-strong",
      backgroundColor: "paper",
      textAlign: "start",
    });
    await expectMeasures(() => title, {
      fontSize: "fs-xs",
      fontWeight: 500,
      color: "ink",
    });
    await expectMeasures(
      () =>
        screen.getByText(
          text(
            "從曲庫把版本加入這張專輯。",
            "Add versions from the library to this album.",
          ),
        ),
      { fontSize: 12, color: "ink-mute" },
    );
  },
};
export const RowDark: Story = { ...Row, ...dark };

// Regression for issue #159: the state of a whole page had the small text and icon of a section.
export const Page: Story = {
  args: {
    state: "empty",
    variant: "page",
    icon: <Icon icon={SearchX} />,
    title: text("找不到「zzzz」", "No results for “zzzz”"),
    description: text(
      "請換一個關鍵字，或回報缺少的歌曲。搜尋範圍包括歌名、歌詞、作者與專輯。",
      "Try another keyword, or report the missing song. The search covers titles, lyrics, authors and albums.",
    ),
    action: [
      <Button key="semantic" variant="secondary">
        {text("依意思搜尋", "Search by meaning")}
      </Button>,
      <Button key="report">
        {text("回報缺少的歌曲", "Report a missing song")}
      </Button>,
    ],
  },
  play: async () => {
    const title = screen.getByText(
      text("找不到「zzzz」", "No results for “zzzz”"),
    );
    await expectMeasures(() => title, {
      fontSize: "fs-2xl",
      color: "ink-soft",
    });
    const page = closest(() => title, "[role=status]");
    await expectMeasures(page, { gap: 18, borderBottomWidth: 0 });
    await expect(getComputedStyle(page()).paddingTop).toBe("64px");
    await expectMeasures(() => page().querySelector("svg") ?? page(), {
      width: 56,
      height: 56,
      color: "ink-faint",
    });
    await expectMeasures(
      () =>
        screen.getByText(
          new RegExp(text("^請換一個關鍵字", "^Try another keyword"), "u"),
        ),
      {
        fontSize: "fs-xs",
        color: "ink-mute",
      },
    );
    const report = screen.getByRole("button", {
      name: text("回報缺少的歌曲", "Report a missing song"),
    });
    await expectMeasures(() => report.parentElement ?? report, { gap: 8 });
  },
};
export const PageDark: Story = { ...Page, ...dark };
