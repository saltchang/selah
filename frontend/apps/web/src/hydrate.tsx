import type { ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { TypedBeforeHydration, type Typed } from "./ui/typedBeforeHydration";

type Field = Readonly<
  Pick<HTMLInputElement, "value" | "defaultValue" | "dispatchEvent">
>;

/** Takes over the prerendered page in `#root`, with what the member typed into it while the JavaScript loaded. */
export const hydrate = (
  app: Readonly<ReactElement>,
  onRecoverableError?: (error: unknown) => void,
): void => {
  const root = document.getElementById("root");
  if (root === null) return;
  const typed: Typed = Array.from(root.querySelectorAll("input")).flatMap(
    (input: Field) =>
      input.value === input.defaultValue ? [] : [[input, input.value] as const],
  );
  hydrateRoot(
    root,
    <TypedBeforeHydration value={typed}>{app}</TypedBeforeHydration>,
    { onRecoverableError },
  );
};
