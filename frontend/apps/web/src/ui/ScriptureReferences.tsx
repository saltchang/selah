import { useLingui } from "@lingui/react";
import {
  parsePassage,
  passageNumbers,
  scriptureBooks,
  type PassageField,
  type PassageProblem,
  type ScripturePassage,
} from "@selah/core/domain/link";
import { Button } from "@selah/ui/Button";
import { ComboBox } from "@selah/ui/ComboBox";
import { Form } from "@selah/ui/Form";
import { NumberField } from "@selah/ui/NumberField";
import { Option } from "@selah/ui/Option";
import { useState } from "react";
import { bookNames } from "./bookNames";
import type { Message } from "./errors";
import {
  LinkSection,
  RemoveButton,
  useFocusOnRefusal,
  type LinkEdit,
} from "./LinkSection";
import { linkLabels } from "./linkLabels";
import {
  workLinksKey,
  type LinksOfWork,
  type WorkLinkActions,
} from "./queries";

type NumberName = Exclude<PassageField, "book">;

const messages = {
  book: /*i18n*/ { id: "library.references.book", message: "Book" },
  add: /*i18n*/ {
    id: "library.references.add",
    message: "Add the reference",
  },
  noBook: /*i18n*/ {
    id: "library.references.noBook",
    message: "Choose a book.",
  },
  beforeStart: /*i18n*/ {
    id: "library.references.beforeStart",
    message: "The end cannot be before the start.",
  },
  missing: /*i18n*/ {
    id: "library.references.missing",
    message: "Enter a verse for both the start and the end, or for neither.",
  },
};

const unknownChapter: Message = /*i18n*/ {
  id: "library.references.unknownChapter",
  message: "Enter a chapter of this book.",
};
const unknownVerse: Message = /*i18n*/ {
  id: "library.references.unknownVerse",
  message: "Enter a verse from 1 to 176.",
};

const numbers: Record<
  NumberName,
  Readonly<{ label: Message; unknown: Message }>
> = {
  startChapter: {
    label: /*i18n*/ {
      id: "library.references.startChapter",
      message: "From chapter",
    },
    unknown: unknownChapter,
  },
  startVerse: {
    label: /*i18n*/ {
      id: "library.references.startVerse",
      message: "From verse (optional)",
    },
    unknown: unknownVerse,
  },
  endChapter: {
    label: /*i18n*/ {
      id: "library.references.endChapter",
      message: "To chapter (optional)",
    },
    unknown: unknownChapter,
  },
  endVerse: {
    label: /*i18n*/ {
      id: "library.references.endVerse",
      message: "To verse (optional)",
    },
    unknown: unknownVerse,
  },
};
const numberNames = [
  "startChapter",
  "startVerse",
  "endChapter",
  "endVerse",
] as const;

const books = scriptureBooks.map((id) => ({ id }));

const usePassageName = () => {
  const { _ } = useLingui();
  return (passage: ScripturePassage) =>
    `${_(bookNames[passage.book])} ${passageNumbers(passage)}`;
};

const empty: Readonly<Record<PassageField, string>> = {
  book: "",
  startChapter: "",
  startVerse: "",
  endChapter: "",
  endVerse: "",
};

function ReferenceForm({
  workId,
  links,
  edit,
}: Readonly<{ workId: string; links: WorkLinkActions; edit: LinkEdit }>) {
  const { _ } = useLingui();
  const nameOf = usePassageName();
  const [typed, setTyped] = useState(empty);
  const [problem, setProblem] = useState<PassageProblem | null>(null);
  const [refusals, setRefusals] = useState(0);
  const form = useFocusOnRefusal(refusals);
  const type = (field: PassageField, value: string) => {
    setTyped((latest) => ({ ...latest, [field]: value }));
    setProblem(null);
  };
  const submit = async () => {
    const parsed = parsePassage(typed);
    if (!parsed.ok) {
      setProblem(parsed.problem);
      setRefusals(refusals + 1);
      return;
    }
    const passage = parsed.value;
    const save = () => links.addReference(workId, passage);
    if (await edit.add(nameOf(passage), save))
      setTyped((latest) => (latest === typed ? empty : latest));
  };
  const numberError = (name: NumberName): Message =>
    problem === null || problem.reason === "unknown"
      ? numbers[name].unknown
      : messages[problem.reason];
  return (
    <div ref={form}>
      <Form
        validationBehavior="aria"
        onSubmit={(event: Readonly<{ preventDefault: () => void }>) => {
          event.preventDefault();
          void submit();
        }}
      >
        <ComboBox
          label={_(messages.book)}
          errorMessage={_(messages.noBook)}
          isInvalid={problem?.field === "book"}
          defaultItems={books}
          selectedKey={typed.book === "" ? null : typed.book}
          onSelectionChange={(book) => type("book", String(book ?? ""))}
        >
          {({ id }) => <Option id={id}>{_(bookNames[id])}</Option>}
        </ComboBox>
        {/* A number field reports its value when it loses the focus. An error that hides only then moves the button away
            from the pointer that presses it. */}
        <div
          className="grid grid-cols-2 gap-3"
          onInput={() => setProblem(null)}
        >
          {numberNames.map((name) => (
            <NumberField
              key={name}
              label={_(numbers[name].label)}
              value={typed[name] === "" ? Number.NaN : Number(typed[name])}
              onChange={(value) =>
                type(name, Number.isNaN(value) ? "" : String(value))
              }
              isInvalid={problem?.field === name}
              errorMessage={_(numberError(name))}
              formatOptions={{ useGrouping: false }}
              hidesButtons
            />
          ))}
        </div>
        <div>
          <Button type="submit" variant="secondary">
            {_(messages.add)}
          </Button>
        </div>
      </Form>
    </div>
  );
}

/** The scripture references of a work. */
export function ScriptureReferences({ workId, links, canChange }: LinksOfWork) {
  const nameOf = usePassageName();
  return (
    <LinkSection
      title={linkLabels.references}
      queryKey={[...workLinksKey, "references", workId]}
      load={() => links.referencesOf(workId)}
      canChange={canChange}
      list={(references, edit) => (
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {references.map((reference) => (
            <li
              key={reference.id}
              className="flex min-h-11 items-center justify-between gap-3 text-fs-md text-gold-text"
            >
              <span>{nameOf(reference)}</span>
              {edit && (
                <RemoveButton
                  name={nameOf(reference)}
                  onPress={() =>
                    void edit.remove(nameOf(reference), () =>
                      links.removeReference(workId, reference.id),
                    )
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
      form={(_references, edit) => (
        <ReferenceForm workId={workId} links={links} edit={edit} />
      )}
    />
  );
}
