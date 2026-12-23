import { beforeAll, describe, expect, it } from "vitest";
import {
  type DesignSystem,
  classProblems,
  componentClassProblems,
  componentCssProblems,
  cssProblems,
  storyNameProblems,
  styleProblems,
  styleSheetProblems,
  loadDesignSystem,
} from "./designLint.ts";

let designSystem: DesignSystem;
beforeAll(async () => {
  designSystem = await loadDesignSystem();
});

const lint = (className: string): readonly string[] =>
  classProblems(designSystem, {
    file: "Button.tsx",
    content: `const button = "${className}";`,
  });

describe("classProblems", () => {
  it("accepts classes of design tokens", () => {
    expect(
      lint(
        "bg-primary text-on-primary text-fs-xs h-hit-min rounded-full pressed:bg-pressed shadow-popover",
      ),
    ).toEqual([]);
  });

  it("rejects a Tailwind default color", () => {
    expect(lint("bg-blue-600")).toEqual([
      "Button.tsx:1: bg-blue-600 uses blue-600, which is not a design token",
    ]);
  });

  it("rejects an arbitrary value", () => {
    expect(lint("text-[13px]")).toEqual([
      "Button.tsx:1: text-[13px] uses an arbitrary value; use a design token",
    ]);
  });

  it("rejects an arbitrary opacity modifier", () => {
    expect(lint("bg-primary/[0.37]")).toEqual([
      "Button.tsx:1: bg-primary/[0.37] uses an arbitrary value; use a design token",
    ]);
  });

  it("rejects an arbitrary property", () => {
    expect(lint("[color:red]")).toEqual([
      "Button.tsx:1: [color:red] uses an arbitrary value; use a design token",
    ]);
  });

  it("accepts a system color in forced colors mode", () => {
    expect(lint("forced-colors:outline-[Highlight]")).toEqual([]);
  });

  it("names a base token", () => {
    expect(lint("bg-navy-900")).toEqual([
      "Button.tsx:1: bg-navy-900 uses the base token navy-900; use a semantic token",
    ]);
  });

  it("ignores words that are not Tailwind classes", () => {
    expect(lint("Save the text from px to the music work")).toEqual([]);
  });
});

describe("cssProblems", () => {
  it("rejects a token value written outside the DTCG JSON", () => {
    expect(
      cssProblems({
        file: "app.css",
        content: ":root {\n  --color-ink: #000;\n}\n",
      }),
    ).toEqual([
      "app.css:2: --color-ink sets a design token; change @selah/tokens/tokens/*.json",
    ]);
  });

  it("rejects a token set in a one-line rule", () => {
    expect(
      cssProblems({ file: "app.css", content: ":root { --color-ink: #000; }" }),
    ).toEqual([
      "app.css:1: --color-ink sets a design token; change @selah/tokens/tokens/*.json",
    ]);
  });

  it("rejects a new property in a namespace that the design tokens own", () => {
    expect(
      cssProblems({
        file: "app.css",
        content:
          "@theme {\n  --color-brand: #0000ff;\n  --text-huge: 13px;\n}\n",
      }),
    ).toEqual([
      "app.css:2: --color-brand sets a design token; change @selah/tokens/tokens/*.json",
      "app.css:3: --text-huge sets a design token; change @selah/tokens/tokens/*.json",
    ]);
  });

  it("accepts a property that is not a token, and a token read with var()", () => {
    expect(
      cssProblems({
        file: "app.css",
        content: "body {\n  --gap: 4px;\n  color: var(--color-ink);\n}\n",
      }),
    ).toEqual([]);
  });
});

describe("styleProblems", () => {
  it("rejects a style prop, which bypasses the classes of design tokens", () => {
    expect(
      styleProblems({
        file: "Icon.tsx",
        content: 'const a = 1;\n<span style={{ color: "#0000ff" }} />\n',
      }),
    ).toEqual([
      "Icon.tsx:2: a style prop sets values outside the design tokens; use the classes of design tokens",
    ]);
  });

  it("rejects a style prop written with spaces around =", () => {
    expect(
      styleProblems({ file: "Icon.tsx", content: "<span style = {{}} />" }),
    ).toEqual([
      "Icon.tsx:1: a style prop sets values outside the design tokens; use the classes of design tokens",
    ]);
  });
});

describe("componentCssProblems", () => {
  it("rejects a CSS file beside a component", () => {
    expect(
      componentCssProblems({
        file: "frontend/packages/ui/src/Button.css",
        content: ".a { color: #ff0000; font-size: 13px; }",
      }),
    ).toEqual([
      "frontend/packages/ui/src/Button.css: a component takes its styles from @selah/styles, not from a CSS file of its own",
    ]);
  });
});

describe("styleSheetProblems", () => {
  const lintCss = (content: string): readonly string[] =>
    styleSheetProblems({ file: "button.css", content });
  const inRule = (declaration: string): readonly string[] =>
    lintCss(`.selah-button {\n  ${declaration}\n}\n`);

  it("accepts design tokens, relative values and a breakpoint", () => {
    expect(
      lintCss(`/* 44 px, #fff */
.selah-button {
  height: calc(var(--spacing) * 9);
  min-height: 100dvh;
  border: var(--border-width-thin) solid var(--color-line);
  background-color: transparent;
  letter-spacing: 0.1em;
  rotate: 90deg;
  &:is(a):hover {
    inset: 0 50%;
  }
  @media (width >= 640px) {
    padding: 0;
  }
}`),
    ).toEqual([]);
  });

  it.each([
    ["color: #ff0000;", "color uses #ff0000"],
    ["background-color: rgb(0 0 0);", "background-color uses rgb("],
    ["border: 0 solid red;", "border uses red"],
    ["font-size: 13px;", "font-size uses 13px"],
    ["padding: 0 .5rem", "padding uses .5rem"],
    ["margin: calc(var(--spacing) + 1px);", "margin uses 1px"],
    ["font-size: 2em;", "font-size uses 2em"],
    ["transition-duration: 150ms;", "transition-duration uses 150ms"],
    ["color: Highlight;", "color uses Highlight"],
    ["color: var(--color-primry);", "color uses --color-primry"],
    ["color: var(--palette-navy-900);", "color uses --palette-navy-900"],
    ["text-shadow: 0 0 var(--spacing) red;", "text-shadow uses red"],
    ["filter: drop-shadow(0 0 var(--spacing) red);", "filter uses red"],
    ["column-rule: 0 solid red;", "column-rule uses red"],
  ])("rejects %s", (declaration, problem) => {
    expect(inRule(declaration)).toEqual([
      `button.css:2: ${problem}, which is not a design token`,
    ]);
  });

  it("accepts a system color in forced colors mode only", () => {
    expect(
      lintCss(
        ".a {\n  @media (forced-colors: active) {\n    color: Mark;\n  }\n  color: Mark;\n}",
      ),
    ).toEqual(["button.css:5: color uses Mark, which is not a design token"]);
  });

  it("rejects a system color outside forced colors mode", () => {
    expect(
      lintCss("@media not (forced-colors: active) {\n  .a { color: Mark; }\n}"),
    ).toEqual(["button.css:2: color uses Mark, which is not a design token"]);
  });

  it("rejects a width that is not a breakpoint", () => {
    expect(lintCss("@media (width >= 700px) {\n}")).toEqual([
      "button.css:1: 700px is not the value of a breakpoint token",
    ]);
  });
});

describe("componentClassProblems", () => {
  const lintTsx = (content: string): readonly string[] =>
    componentClassProblems({ file: "Button.tsx", content });

  it("accepts the classes of @selah/styles", () => {
    expect(
      lintTsx(
        '<a className="selah-button selah-link" /><b className={x === "y" ? "selah-a" : "selah-b"} />',
      ),
    ).toEqual([]);
  });

  it("rejects a Tailwind class", () => {
    expect(lintTsx('<a\n  className={x ? "selah-a" : "flex p-2"} />')).toEqual([
      "Button.tsx:2: flex is not a class of @selah/styles",
      "Button.tsx:2: p-2 is not a class of @selah/styles",
    ]);
  });

  it.each([
    ["{PAD}", "PAD"],
    ['{on ? PAD : "selah-a"}', "PAD"],
    ['{PAD ?? "selah-a"}', 'PAD ?? "selah-a"'],
    ["{`selah-a ${PAD}`}", "`selah-a ${PAD"],
  ])("rejects a class that it cannot read in %s", (expression, value) => {
    expect(lintTsx(`<a className=${expression} />`)).toEqual([
      `Button.tsx:1: className takes ${value}; write the class of @selah/styles in className`,
    ]);
  });
});

describe("storyNameProblems", () => {
  const lintStories = (content: string): readonly string[] =>
    storyNameProblems({ file: "Button.stories.tsx", content });

  it("accepts names that describe the look, and an issue number in a comment", () => {
    expect(
      lintStories(
        '// Regression for issue #159: the text was too large.\nexport const Large: Story = {\n  name: "C#7 and Issues",\n};\n',
      ),
    ).toEqual([]);
  });

  it.each([
    ["export const Issue159Large: Story = {};", "Issue159Large"],
    ["export const LargeIssue_159: Story = {};", "LargeIssue_159"],
    ['export const A: Story = { name: "Issue 159 large" };', "Issue 159 large"],
    ["const meta = { title: 'Button #159' };", "Button #159"],
    ["const meta = { title: 'Bug#159' };", "Bug#159"],
    ['const meta = { id: "button-issue-159" };', "button-issue-159"],
    ['Large.storyName = "Issue 159";', "Issue 159"],
    ["export { Large as Issue159Large };", "Issue159Large"],
  ])("rejects %s", (line, name) => {
    expect(lintStories(`\n${line}`)).toEqual([
      `Button.stories.tsx:2: ${name} has an issue number; name the look of the story, and write the issue number in a comment`,
    ]);
  });
});
