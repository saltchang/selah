import type { Meta, StoryObj } from "@storybook/react-vite";
import { Disc3, SearchX } from "lucide-react";
import { expect, screen } from "storybook/test";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { StateView } from "./StateView";
import { dark } from "./play";
import { closest, expectMeasures } from "./storyChecks";

const meta = {
  component: StateView,
  args: { state: "loading", title: "Loading the reports" },
} satisfies Meta<typeof StateView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};
export const LoadingDark: Story = { ...Loading, ...dark };

export const Empty: Story = {
  args: {
    state: "empty",
    title: "No reports match the filters.",
    description: "Change the filters or show all the reports.",
  },
};
export const EmptyDark: Story = { ...Empty, ...dark };

export const Error: Story = {
  args: {
    state: "error",
    title: "The reports could not load.",
    description: "Check the connection and try again.",
    action: <Button variant="secondary">Try again</Button>,
  },
};
export const ErrorDark: Story = { ...Error, ...dark };

export const Done: Story = {
  args: {
    state: "done",
    title: "The report is sent.",
    description: "The worship team reads it within a week.",
  },
};
export const DoneDark: Story = { ...Done, ...dark };

// Regression for issue #159: an empty list of songs was a centered column with the icon of an inbox.
export const Issue159Row: Story = {
  args: {
    state: "empty",
    variant: "row",
    icon: <Icon icon={Disc3} />,
    title: "No songs yet",
    description: "Add versions from the library to this album.",
  },
  play: async () => {
    const title = screen.getByText("No songs yet");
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
      () => screen.getByText("Add versions from the library to this album."),
      { fontSize: 12, color: "ink-mute" },
    );
  },
};
export const Issue159RowDark: Story = { ...Issue159Row, ...dark };

// Regression for issue #159: the state of a whole page had the small text and icon of a section.
export const Issue159Page: Story = {
  args: {
    state: "empty",
    variant: "page",
    icon: <Icon icon={SearchX} />,
    title: "No results for “zzzz”",
    description:
      "Try another keyword, or report the missing song. The search covers titles, lyrics, authors and albums.",
    action: [
      <Button key="semantic" variant="secondary">
        Search by meaning
      </Button>,
      <Button key="report">Report a missing song</Button>,
    ],
  },
  play: async () => {
    const title = screen.getByText("No results for “zzzz”");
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
    await expectMeasures(() => screen.getByText(/^Try another keyword/u), {
      fontSize: "fs-xs",
      color: "ink-mute",
    });
    const report = screen.getByRole("button", {
      name: "Report a missing song",
    });
    await expectMeasures(() => report.parentElement ?? report, { gap: 8 });
  },
};
export const Issue159PageDark: Story = { ...Issue159Page, ...dark };
