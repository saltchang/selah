// Based on starters/tailwind/src/Form.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the gap between fields uses a spacing token; no className or style.
import {
  Form as AriaForm,
  type FormProps as AriaFormProps,
} from "react-aria-components";
import type { Elements } from "./elements";

export type FormProps = Omit<
  AriaFormProps,
  "className" | "style" | "children" | "validationErrors"
> &
  Readonly<{ children: Elements }>;

// With the default native validation, a submit with errors shows each field's error and moves focus to the first
// field with an error, so a screen reader reads that field and its error.
export function Form(props: Readonly<FormProps>) {
  return <AriaForm {...props} className="flex flex-col gap-6" />;
}
