import { useLingui } from "@lingui/react";
import {
  parsePersonFields,
  type Person,
  type PersonFields as Fields,
} from "@selah/core/domain/person";
import { TextField } from "@selah/ui/TextField";
import { creditsKey, personKey } from "./queries";
import { RecordForm, type RecordFormProps } from "./RecordForm";
import type { EditableRecord } from "./useRecordEdit";

export const personEdit: EditableRecord<Person, Fields, Fields> = {
  fieldsOf: ({ name }) => ({ name }),
  typedOf: ({ name }) => ({ name }),
  parse: parsePersonFields,
  queryKey: ({ id }) => personKey(id),
  listsKey: creditsKey,
};

const messages = {
  name: /*i18n*/ { id: "library.person.nameField", message: "Name" },
  invalidName: /*i18n*/ {
    id: "library.person.invalidName",
    message: "Enter a name of 1 to 200 characters.",
  },
  stale: /*i18n*/ {
    id: "library.updatePerson.stale",
    message:
      "Someone changed this person, and your changes are not saved. Reload shows the latest name and discards your changes.",
  },
};

/** The form of the person's name. */
export function PersonFields({
  isSaving,
  ...form
}: RecordFormProps<Person, Fields>) {
  const { _ } = useLingui();
  return (
    <RecordForm {...form} stale={messages.stale}>
      {(field) => (
        <TextField
          {...field("name", messages.invalidName)}
          variant="title"
          isRequired
          label={_(messages.name)}
          isReadOnly={isSaving}
        />
      )}
    </RecordForm>
  );
}
