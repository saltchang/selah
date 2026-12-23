import { useLingui } from "@lingui/react";
import type { NewPerson, PersonGateway } from "@selah/core/application/person";
import {
  hasPersonNamed,
  parsePersonFields,
  type CreditRole,
  type PersonSummary,
} from "@selah/core/domain/person";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { ComboBox } from "@selah/ui/ComboBox";
import { Form } from "@selah/ui/Form";
import { Option } from "@selah/ui/Option";
import { Select } from "@selah/ui/Select";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { creditRoleNames } from "./creditLabels";
import { reasonOf } from "./errors";
import { peopleQuery } from "./queries";
import { useOnline } from "./useOnline";

const messages = {
  form: /*i18n*/ { id: "library.credits.form", message: "Add a credit" },
  role: /*i18n*/ { id: "library.credits.role", message: "Role" },
  person: /*i18n*/ { id: "library.credits.person", message: "Person" },
  hint: /*i18n*/ {
    id: "library.credits.hint",
    message: "Type a name to find a person.",
  },
  finding: /*i18n*/ {
    id: "library.credits.finding",
    message: "Looking for people…",
  },
  create: /*i18n*/ {
    id: "library.credits.create",
    message: "Create “{name}”",
  },
  choose: /*i18n*/ {
    id: "library.credits.choose",
    message: "Type a name, then choose a person from the list.",
  },
  add: /*i18n*/ { id: "library.credits.add", message: "Add" },
};

export type CreditedPerson = PersonSummary | NewPerson;

// The IDs of the options that are not a person. The ID of a person is a UUID.
const newId = "new";
const hintId = "hint";

const choicesOf = (
  found: readonly PersonSummary[] | undefined,
  name: string | null,
): readonly PersonSummary[] => {
  // React Aria opens the list on typing only when it already has an option.
  if (name === null || found === undefined)
    return [{ id: hintId, name: name ?? "" }];
  return hasPersonNamed(found, name) ? found : [...found, { id: newId, name }];
};

const keyOf = (chosen: CreditedPerson | null) =>
  chosen && ("id" in chosen ? chosen.id : newId);

/** The person field: what the editor typed, the people it finds, and the chosen person. */
const usePersonField = (find: PersonGateway["find"]) => {
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<CreditedPerson | null>(null);
  const [round, setRound] = useState(0);
  const typed = parsePersonFields({ name: text });
  const name = typed.ok ? typed.value.name : null;
  const { data, error } = useQuery(peopleQuery(find, name));
  const choices = error === null ? choicesOf(data, name) : [];

  const choose = (id: string) => {
    const choice = choices.find((candidate) => candidate.id === id);
    // React Aria gives the chosen key again when the field loses the focus.
    if (choice === undefined || id === keyOf(chosen)) return;
    setText(choice.name);
    setChosen(
      id === newId
        ? { name: choice.name, idempotencyKey: crypto.randomUUID() }
        : choice,
    );
  };
  const type = (next: string) => {
    setText(next);
    setChosen((latest) => (latest?.name === next ? latest : null));
  };
  const clear = () => {
    setText("");
    setChosen(null);
  };
  return {
    text,
    type,
    choices,
    choose,
    chosen,
    failure: error && reasonOf(error),
    clear,
    round,
    /** Clears the field for the next person. */
    restart: () => {
      clear();
      setRound(round + 1);
    },
  };
};

type PersonField = Readonly<ReturnType<typeof usePersonField>>;

function PersonComboBox({ field }: Readonly<{ field: PersonField }>) {
  const { _ } = useLingui();
  const online = useOnline();
  const labelOf = ({ id, name }: Readonly<PersonSummary>) => {
    if (id === hintId) return _(name === "" ? messages.hint : messages.finding);
    return id === newId ? _({ ...messages.create, values: { name } }) : name;
  };
  return (
    <ComboBox
      label={_(messages.person)}
      isRequired
      isDisabled={!online}
      validate={() => (field.chosen === null ? _(messages.choose) : null)}
      items={field.choices}
      inputValue={field.text}
      onInputChange={field.type}
      selectedKey={keyOf(field.chosen)}
      onSelectionChange={(key) => {
        // Null: the editor left the field without a choice. The list opens again if the text stays.
        if (key === null) field.clear();
        else field.choose(String(key));
      }}
    >
      {(choice: Readonly<PersonSummary>) => (
        <Option
          id={choice.id}
          textValue={choice.name}
          isDisabled={choice.id === hintId}
        >
          <>{labelOf(choice)}</>
        </Option>
      )}
    </ComboBox>
  );
}

/** The form that credits a person. It lists the people with the typed name first, and offers to create a new one last. */
export function AddCredit({
  roles,
  find,
  onAdd,
}: Readonly<{
  roles: readonly CreditRole[];
  find: PersonGateway["find"];
  /** Resolves to whether selah has the credit now. */
  onAdd: (role: CreditRole, person: CreditedPerson) => Promise<boolean>;
}>) {
  const { _ } = useLingui();
  const online = useOnline();
  const [role, setRole] = useState(roles[0]);
  const field = usePersonField(find);
  const add = async () => {
    if (role === undefined || field.chosen === null) return;
    if (await onAdd(role, field.chosen)) field.restart();
  };
  return (
    <Form
      aria-label={_(messages.form)}
      // An action would reset the fields after a failure too, and the editor would lose the choice.
      onSubmit={(event: Readonly<{ preventDefault: () => void }>) => {
        event.preventDefault();
        void add();
      }}
    >
      {field.failure && <Banner tone="danger">{_(field.failure)}</Banner>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <Select
          label={_(messages.role)}
          value={role ?? null}
          onChange={(key) =>
            setRole((latest) => roles.find((known) => known === key) ?? latest)
          }
        >
          {roles.map((known) => (
            <Option key={known} id={known}>
              {_(creditRoleNames[known])}
            </Option>
          ))}
        </Select>
        <div className="min-w-0 flex-1">
          {/* A new field has its list closed. The old one would open the list when its text is cleared, and keep it open offline. */}
          <PersonComboBox key={`${field.round}-${online}`} field={field} />
        </div>
        <Button type="submit" isDisabled={!online}>
          {_(messages.add)}
        </Button>
      </div>
    </Form>
  );
}
