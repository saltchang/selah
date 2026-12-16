import type { ReactElement } from "react";

type Child = string | Readonly<ReactElement> | false | null;

/**
 * The children a component takes: text, an element, or a list of both, where a condition such as
 * `isAdmin && <Button />` may leave a gap. Unlike ReactNode, every part is readonly, as the lint rule
 * `prefer-readonly-parameter-types` requires of props.
 */
export type Content = Child | readonly Child[];
