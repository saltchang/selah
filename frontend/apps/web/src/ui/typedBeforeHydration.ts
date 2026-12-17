import { createContext, use, useEffect } from "react";

/** The inputs of a prerendered page that the member typed into before the client took the page over, with their values. */
export type Typed = readonly (readonly [
  Readonly<Pick<HTMLInputElement, "dispatchEvent">>,
  string,
])[];

export const TypedBeforeHydration = createContext<Typed>([]);

// React tracks the value it last saw through the element's own `value` setter. Clearing it there and setting the typed
// value past it makes the input event a change, so React Aria's state of the field takes the value.
const retype = (typed: Typed): void => {
  for (const [input, value] of typed) {
    Reflect.set(input, "value", "");
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
};

/**
 * Gives the fields of a prerendered form back what the member typed before hydration. React Aria's text fields hold their
 * value in state, so the first render after hydration clears it. The form's own effect runs once its Suspense boundary
 * has hydrated, when React handles the input events.
 */
export const useTypedBeforeHydration = (): void => {
  const typed = use(TypedBeforeHydration);
  useEffect(() => retype(typed), [typed]);
};
