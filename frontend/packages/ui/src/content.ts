import type { ReactElement } from "react";

type Child = Readonly<ReactElement> | false | null;

/** The children of an overlay: one element or several, where a condition such as `isAdmin && <Button />` may leave a gap. */
export type Content = Child | readonly Child[];
