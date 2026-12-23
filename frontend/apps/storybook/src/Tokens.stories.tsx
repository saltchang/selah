import semantic from "@selah/tokens/tokens/semantic.json";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { text } from "@selah/ui/storyText";

const names = (group: Readonly<Record<string, unknown>>): readonly string[] =>
  Object.keys(group).filter((name) => !name.startsWith("$"));

function Tokens() {
  return (
    <div className="flex flex-col gap-8 p-6 font-sans text-ink">
      <section>
        <h2 className="mb-3 text-fs-xl">{text("顏色", "Color")}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {names(semantic.color).map((name) => (
            <li className="flex items-center gap-3" key={name}>
              <span
                className="size-10 shrink-0 rounded-sm border border-line"
                style={{ background: `var(--color-${name})` }}
              />
              <code className="font-mono text-fs-2xs">{name}</code>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-fs-xl">{text("字型", "Font")}</h2>
        <p className="text-fs-lg">The Lord is my shepherd; I shall not want.</p>
        <p className="text-fs-lg">耶和華是我的牧者，我必不致缺乏。</p>
        <p className="font-mono text-fs-lg">G 4/4 ♩=72 No. 23 125%</p>
      </section>
      <section>
        <h2 className="mb-3 text-fs-xl">{text("字級", "Font size")}</h2>
        {names(semantic.text).map((name) => (
          <p key={name} style={{ fontSize: `var(--text-${name})` }}>
            {name} 詩篇 Psalm
          </p>
        ))}
      </section>
    </div>
  );
}

const meta = {
  title: "Design tokens",
  component: Tokens,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Tokens>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Light: Story = {};

export const Dark: Story = { globals: { theme: "dark" } };
