import type { Meta, StoryObj } from "@storybook/react-vite";
import { Board, loadBoard, type BoardData } from "./Board";

type Context = Readonly<{
  loaded: Readonly<Record<string, unknown>>;
  globals: Readonly<Record<string, unknown>>;
}>;

const meta = {
  title: "Board",
  component: Board,
  // The Board reads the files of a built Storybook, which Vitest does not serve: e2e/board.spec.ts tests it.
  tags: ["!test", "!manifest"],
  parameters: { layout: "fullscreen" },
  args: { stories: [], changedShots: [], globals: "" },
  loaders: [async () => ({ board: await loadBoard() })],
  render: (_: unknown, { loaded, globals }: Context) => (
    <Board
      {...(loaded["board"] as BoardData)}
      globals={`theme:${String(globals["theme"])};locale:${String(globals["locale"])}`}
    />
  ),
} satisfies Meta<typeof Board>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
