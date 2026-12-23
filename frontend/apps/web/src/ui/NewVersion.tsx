import { useLingui } from "@lingui/react";
import { parseNewVersion } from "@selah/core/domain/version";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { useQueryClient } from "@tanstack/react-query";
import type { LibraryActions } from "./MusicWorkList";
import {
  musicWorkKey,
  musicWorksKey,
  searchKey,
  versionRecordsKey,
  versionsKey,
} from "./queries";
import { RecordForm, type RecordFormProps } from "./RecordForm";
import { useNewRecord } from "./useRecordEdit";
import {
  blankVersion,
  refusedVersionField,
  VersionInputs,
  type TypedVersionForm,
} from "./VersionFields";

export const newVersionTitle = /*i18n*/ {
  id: "library.createVersion.title",
  message: "New version",
};

const labels = {
  unchanged: /*i18n*/ {
    id: "library.create.unchanged",
    message: "Nothing entered yet",
  },
  unsaved: /*i18n*/ {
    id: "library.createVersion.unsaved",
    message: "The version is not added yet",
  },
  done: /*i18n*/ {
    id: "library.createVersion.done",
    message: "Add version",
  },
};

/** The form that adds a version to the work. It starts closed. */
export const useNewVersion = (
  musicWorkId: string,
  create: LibraryActions["version"]["create"],
) => {
  const queryClient = useQueryClient();
  return useNewRecord(
    {
      blank: blankVersion,
      labels,
      parse: parseNewVersion,
      refusedField: refusedVersionField,
      create: (version, key) => create(musicWorkId, version, key),
      onCreated: () => {
        for (const queryKey of [
          versionsKey,
          versionRecordsKey,
          musicWorkKey(musicWorkId),
          musicWorksKey,
          searchKey,
        ])
          void queryClient.invalidateQueries({ queryKey });
        return Promise.resolve();
      },
    },
    false,
  );
};

export function NewVersionForm({
  draft,
  isSaving,
  onChange,
}: Omit<RecordFormProps<null, TypedVersionForm>, "onReload">) {
  const { _ } = useLingui();
  return (
    <RecordForm draft={draft} onChange={onChange}>
      {(field) => (
        <>
          <SectionHeading title={_(newVersionTitle)} />
          <VersionInputs field={field} isSaving={isSaving} isNew />
        </>
      )}
    </RecordForm>
  );
}
