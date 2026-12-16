import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";
import { StateView } from "./StateView";

const meta = {
  component: StateView,
  args: { state: "loading", title: "Loading the reports" },
} satisfies Meta<typeof StateView>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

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
