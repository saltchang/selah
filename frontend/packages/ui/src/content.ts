import type { ReactElement } from "react";

/**
 * The children a component takes: text, elements, or a list of both. Unlike ReactNode, every part is readonly, as
 * the lint rule `prefer-readonly-parameter-types` requires of props.
 */
export type Content =
  | string
  | Readonly<ReactElement>
  | readonly (string | Readonly<ReactElement>)[];
