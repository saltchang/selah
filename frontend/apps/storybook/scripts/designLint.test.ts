import { beforeAll, describe, expect, it } from "vitest";
import {
  type DesignSystem,
  classProblems,
  cssProblems,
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
      "app.css:2: --color-ink is a design token; change it in @selah/tokens/tokens/*.json",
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
