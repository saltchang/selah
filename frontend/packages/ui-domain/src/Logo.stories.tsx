import type { Meta, StoryObj } from "@storybook/react-vite";
import { Logo } from "./Logo";

const meta = { component: Logo } satisfies Meta<typeof Logo>;

export default meta;
type Story = StoryObj<typeof meta>;

const dark = { globals: { theme: "dark" } } as const;

export const Wordmark: Story = { args: { variant: "wordmark" } };
export const WordmarkDark: Story = { ...Wordmark, ...dark };

export const Mark: Story = { args: { variant: "mark" } };
export const MarkDark: Story = { ...Mark, ...dark };
