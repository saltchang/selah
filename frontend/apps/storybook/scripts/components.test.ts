import { describe, expect, it } from "vitest";
import { type Component, describeComponent } from "./components.ts";

const button: Component = {
  id: "button",
  meta: {
    displayName: "Button",
    filePath: "../../packages/ui/src/Button.tsx",
    props: {
      isDisabled: {
        name: "isDisabled",
        required: false,
        type: { name: "boolean" },
        description: "Whether the button is disabled.",
        defaultValue: null,
        parent: {
          name: "ButtonProps",
          fileName: "../../../node_modules/react-aria/useButton.d.ts",
        },
      },
      variant: {
        name: "variant",
        required: false,
        type: { name: "enum", raw: '"primary" | "icon"' },
        description: "- `primary`: a text button.\n- `icon`: a round button.",
        defaultValue: { value: "'primary'" },
        parent: {
          name: "ButtonProps",
          fileName: "../../packages/ui/src/Button.tsx",
        },
      },
      children: {
        name: "children",
        required: true,
        type: { name: "string" },
        description: "",
        defaultValue: null,
        parent: {
          name: "ButtonProps",
          fileName: "../../packages/ui/src/Button.tsx",
        },
      },
    },
  },
};

describe("describeComponent", () => {
  it("lists the file, the stories and the props a component declares", () => {
    expect(
      describeComponent(button, ["button--primary", "button--icon-only"]),
    ).toBe(
      [
        "Button: frontend/packages/ui/src/Button.tsx",
        "  stories: button--primary, button--icon-only",
        `  variant?: "primary" | "icon" = 'primary'`,
        "    - `primary`: a text button.",
        "    - `icon`: a round button.",
        "  children: string",
        "  from ButtonProps of an npm package: isDisabled",
      ].join("\n"),
    );
  });
});
