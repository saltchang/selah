// Based on starters/tailwind/src/utils.ts of adobe/react-spectrum, Apache-2.0 (see NOTICE.md). Changed: the outline uses the focus token.
import { tv } from "tailwind-variants";

export const focusRing = tv({
  base: "outline-focus outline-offset-2 forced-colors:outline-[Highlight]",
  variants: {
    isFocusVisible: {
      false: "outline-0",
      true: "outline-2",
    },
  },
});
