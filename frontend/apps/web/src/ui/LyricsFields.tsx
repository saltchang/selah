import { useLingui } from "@lingui/react";
import {
  areWithinLimits,
  isSectionLabel,
  isSectionText,
  maxSections,
  sectionKinds,
  type LyricSection,
  type SectionKind,
} from "@selah/core/domain/lyrics";
import { Button } from "@selah/ui/Button";
import { GridListItem } from "@selah/ui/GridList";
import { Icon } from "@selah/ui/Icon";
import { Plus, X } from "@selah/ui/icons";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { SortableList } from "@selah/ui/SortableList";
import { TextField } from "@selah/ui/TextField";
import { useEffect, useRef, useState } from "react";
import type { FieldState } from "./RecordForm";
import { sectionNames, versionLabels } from "./versionLabels";

const messages = {
  order: /*i18n*/ {
    id: "library.lyrics.order",
    message: "Order of the sections",
  },
  moved: /*i18n*/ {
    id: "library.lyrics.moved",
    message: "{section}, section {position} of {count}",
  },
  section: /*i18n*/ {
    id: "library.lyrics.section",
    message: "Section {position}",
  },
  kind: /*i18n*/ { id: "library.lyrics.kind", message: "Section type" },
  label: /*i18n*/ { id: "library.lyrics.label", message: "Label" },
  text: /*i18n*/ { id: "library.lyrics.text", message: "Text" },
  add: /*i18n*/ { id: "library.lyrics.add", message: "Add a section" },
  remove: /*i18n*/ {
    id: "library.lyrics.remove",
    message: "Delete {section}",
  },
  invalidLabel: /*i18n*/ {
    id: "library.lyrics.invalidLabel",
    message: "Enter a label of 1 to 20 characters.",
  },
  invalidText: /*i18n*/ {
    id: "library.lyrics.invalidText",
    message:
      "Enter a text. All the sections together have at most 10,000 characters.",
  },
};

/** A section in the form, whose `id` stays the same while the member moves and changes it. */
export interface TypedSection extends LyricSection {
  readonly id: string;
}

export const typedLyrics = (
  lyrics: readonly LyricSection[],
): readonly TypedSection[] =>
  lyrics.map(({ kind, label, text }, index) => ({
    id: `${index}`,
    kind,
    label,
    text,
  }));

const unusedId = (sections: readonly TypedSection[]): string =>
  `${Math.max(-1, ...sections.map(({ id }) => Number(id))) + 1}`;

type SectionFieldsProps = Readonly<{
  section: TypedSection;
  name: string;
  isLabelInvalid: boolean;
  isTextInvalid: boolean;
  isSaving: boolean;
  onChange: (change: Partial<LyricSection>) => void;
  onRemove: () => void;
}>;

function SectionFields({
  section: { kind, label, text },
  name,
  isLabelInvalid,
  isTextInvalid,
  isSaving,
  onChange,
  onRemove,
}: SectionFieldsProps) {
  const { _ } = useLingui();
  return (
    <fieldset className="flex flex-col gap-3 border-t border-line pt-4">
      <legend className="sr-only">{name}</legend>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Select
            label={_(messages.kind)}
            value={kind}
            isDisabled={isSaving}
            onChange={(chosen) => onChange({ kind: chosen as SectionKind })}
          >
            {sectionKinds.map((offered) => (
              <Option key={offered} id={offered}>
                {_(sectionNames[offered])}
              </Option>
            ))}
          </Select>
        </div>
        <div className="min-w-0 flex-1">
          <TextField
            label={_(messages.label)}
            value={label}
            isRequired
            isReadOnly={isSaving}
            isInvalid={isLabelInvalid}
            errorMessage={_(messages.invalidLabel)}
            onChange={(typed) => onChange({ label: typed })}
          />
        </div>
        <Button
          variant="icon"
          aria-label={_({ ...messages.remove, values: { section: name } })}
          isDisabled={isSaving}
          onPress={onRemove}
        >
          <Icon icon={X} />
        </Button>
      </div>
      <TextField
        label={_(messages.text)}
        value={text}
        multiline
        isRequired
        isReadOnly={isSaving}
        isInvalid={isTextInvalid}
        errorMessage={_(messages.invalidText)}
        onChange={(typed) => onChange({ text: typed })}
      />
    </fieldset>
  );
}

type NameOf = (section: Readonly<{ id: string }>) => string;

interface OrderedSection extends TypedSection {
  readonly textValue: string;
}

/** The order of the sections, which the member changes by dragging or from the keyboard. */
function SectionOrder({
  sections,
  nameOf,
  isSaving,
  onChange,
}: Readonly<{
  sections: readonly TypedSection[];
  nameOf: NameOf;
  isSaving: boolean;
  onChange: (sections: readonly TypedSection[]) => void;
}>) {
  const { _ } = useLingui();
  const items = sections.map((section): OrderedSection => ({
    ...section,
    textValue: `${nameOf(section)} · ${section.text.trim().split("\n", 1)[0]}`,
  }));
  return (
    <div className="h-52">
      <SortableList
        aria-label={_(messages.order)}
        items={items}
        disabledKeys={isSaving ? sections.map(({ id }) => id) : []}
        onReorder={(moved: readonly OrderedSection[]) =>
          onChange(
            moved.map(({ id, kind, label, text }) => ({
              id,
              kind,
              label,
              text,
            })),
          )
        }
        movedMessage={(section: OrderedSection, position, count) =>
          _({
            ...messages.moved,
            values: { section: nameOf(section), position, count },
          })
        }
      >
        {({ id, textValue }: OrderedSection) => (
          <GridListItem key={id} id={id} textValue={textValue}>
            {textValue}
          </GridListItem>
        )}
      </SortableList>
    </div>
  );
}

/** Whether the text is refused: an invalid text, or the one that takes the sections over their limit. */
const isRefusedText = (
  sections: readonly TypedSection[],
  index: number,
): boolean =>
  !isSectionText(sections[index]?.text ?? "") ||
  !areWithinLimits(sections.slice(0, index + 1));

/** Moves the focus to the label of the last section in `list` once the section that the member adds is there. */
const useAddedFocus = () => {
  const [additions, setAdditions] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (additions === 0) return;
    list.current
      ?.querySelector<HTMLElement>("fieldset:last-of-type input[type=text]")
      ?.focus();
  }, [additions]);
  return { list, focusAdded: () => setAdditions((count) => count + 1) };
};

/** The sections of the lyrics: their order, and the fields of each one. */
export function LyricsFields({
  field: { value: sections, isInvalid, onChange },
  isSaving,
}: Readonly<{
  field: FieldState<readonly TypedSection[]>;
  isSaving: boolean;
}>) {
  const { _ } = useLingui();
  const { list, focusAdded } = useAddedFocus();
  const addButton = useRef<HTMLDivElement>(null);
  const names = new Map(
    sections.map(({ id, label }, index) => [
      id,
      label.trim() ||
        _({ ...messages.section, values: { position: index + 1 } }),
    ]),
  );
  const nameOf: NameOf = ({ id }) => names.get(id) ?? "";
  const add = () => {
    focusAdded();
    onChange([
      ...sections,
      { id: unusedId(sections), kind: "verse", label: "", text: "" },
    ]);
  };
  const change = (changed: string, fields: Partial<LyricSection>) =>
    onChange(
      sections.map((section) =>
        section.id === changed ? { ...section, ...fields } : section,
      ),
    );
  const remove = (removed: string) => {
    onChange(sections.filter(({ id }) => id !== removed));
    // The button that had the focus goes away with its section.
    addButton.current?.querySelector("button")?.focus();
  };

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title={_(versionLabels.lyrics)} size="label" />
      {sections.length < 2 ? null : (
        <SectionOrder
          sections={sections}
          nameOf={nameOf}
          isSaving={isSaving}
          onChange={onChange}
        />
      )}
      <div ref={list} className="flex flex-col gap-4 empty:hidden">
        {sections.map((section, index) => (
          <SectionFields
            key={section.id}
            section={section}
            name={nameOf(section)}
            isLabelInvalid={isInvalid && !isSectionLabel(section.label)}
            isTextInvalid={isInvalid && isRefusedText(sections, index)}
            isSaving={isSaving}
            onChange={(fields) => change(section.id, fields)}
            onRemove={() => remove(section.id)}
          />
        ))}
      </div>
      <div ref={addButton}>
        <Button
          variant="dashed-row"
          isDisabled={isSaving || sections.length >= maxSections}
          onPress={add}
        >
          <>
            <Icon icon={Plus} />
            {_(messages.add)}
          </>
        </Button>
      </div>
    </section>
  );
}
