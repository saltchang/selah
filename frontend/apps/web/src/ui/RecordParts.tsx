import { useLingui } from "@lingui/react";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useEffect, useRef, type ReactElement } from "react";
import type { Message } from "./errors";

/** Why a record shows no text for a field. */
export const noText = {
  missing: /*i18n*/ {
    id: "library.musicWork.missing",
    message: "No {field} yet.",
  },
  needsConnection: /*i18n*/ {
    id: "library.musicWork.needsConnection",
    message: "{field} needs a connection.",
  },
};

export function RecordTitle({
  title,
  takesFocus,
}: Readonly<{
  title: string;
  /** True after an edit, whose form had the focus. */
  takesFocus: boolean;
}>) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesFocus) heading.current?.focus();
  }, [takesFocus]);
  return (
    <h1
      ref={heading}
      tabIndex={-1}
      className="text-fs-3xl font-semibold wrap-anywhere outline-offset-2 outline-focus focus-visible:outline-2"
    >
      {title}
    </h1>
  );
}

export function Section({
  title,
  children,
}: Readonly<{ title: string; children: Readonly<ReactElement> }>) {
  return (
    <section className="flex flex-col gap-2">
      <SectionHeading title={title} size="label" />
      {children}
    </section>
  );
}

/** A section with the paragraphs of one field. */
export function Prose({
  label,
  text,
  empty,
}: Readonly<{ label: Message; text: string | null; empty: Message }>) {
  const { _ } = useLingui();
  const title = _(label);
  return (
    <Section title={title}>
      {text === null ? (
        <StateView
          state="empty"
          variant="row"
          title={_({ ...empty, values: { field: title } })}
        />
      ) : (
        <p className="text-fs-md wrap-anywhere whitespace-pre-line text-ink-soft">
          {text}
        </p>
      )}
    </Section>
  );
}
