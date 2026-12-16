import type { ReactElement } from "react";

// The children of a component that holds other components. Unlike ReactNode, the type is read-only, as the lint asks.
export type Elements =
  Readonly<ReactElement> | readonly (Readonly<ReactElement> | null)[];
