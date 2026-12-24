import { useLingui } from "@lingui/react";
import {
  parseMusicWorkFields,
  type NewMusicWork as Fields,
} from "@selah/core/domain/library";
import { parseNewVersion } from "@selah/core/domain/version";
import { Card } from "@selah/ui/Card";
import { EditBar } from "@selah/ui/EditBar";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { ManageArea } from "./ManageArea";
import { MusicWorkInputs, type TypedMusicWork } from "./MusicWorkFields";
import type { LibraryActions } from "./MusicWorkList";
import { PageTitle } from "./PageTitle";
import { musicWorksKey, searchKey } from "./queries";
import { ConfirmLeave } from "./RecordDetail";
import { RecordForm, type InputsProps } from "./RecordForm";
import { SameTitles } from "./SameTitles";
import { useNewRecord, type NewRecord } from "./useRecordEdit";
import { useOnline } from "./useOnline";
import {
  blankVersion,
  refusedVersionField,
  VersionInputs,
  type TypedVersionForm,
} from "./VersionFields";

type TypedNewWork = TypedMusicWork & TypedVersionForm;

const messages = {
  work: /*i18n*/ { id: "library.musicWork.name", message: "Music work" },
  version: /*i18n*/ {
    id: "library.createMusicWork.version",
    message: "First version",
  },
};

const labels = {
  unchanged: /*i18n*/ {
    id: "library.create.unchanged",
    message: "Nothing entered yet",
  },
  unsaved: /*i18n*/ {
    id: "library.createMusicWork.unsaved",
    message: "The work is not created yet",
  },
  done: /*i18n*/ {
    id: "library.createMusicWork.done",
    message: "Create work",
  },
};

const blank: TypedNewWork = {
  title: "",
  subtitle: "",
  year: "",
  background: "",
  interpretation: "",
  ...blankVersion,
};

const parse: NewRecord<Fields, TypedNewWork, unknown>["parse"] = (typed) => {
  const work = parseMusicWorkFields(typed);
  const version = parseNewVersion(typed);
  if (work.ok && version.ok)
    return { ok: true, value: { ...work.value, version: version.value } };
  return {
    ok: false,
    invalid: [
      ...(work.ok ? [] : work.invalid),
      ...(version.ok ? [] : version.invalid),
    ],
  };
};

function NewWorkInputs({
  field,
  isSaving,
  underTitle,
}: InputsProps<TypedNewWork> &
  Readonly<{ underTitle: Readonly<ReactElement> }>) {
  const { _ } = useLingui();
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Card>
        <div className="flex flex-col gap-5">
          <SectionHeading title={_(messages.work)} />
          <MusicWorkInputs
            field={field}
            isSaving={isSaving}
            underTitle={underTitle}
          />
        </div>
      </Card>
      <Card>
        <div className="flex flex-col gap-5">
          <SectionHeading title={_(messages.version)} />
          <VersionInputs field={field} isSaving={isSaving} isNew />
        </div>
      </Card>
    </div>
  );
}

/** The page that adds a work with its first version. */
export default function NewMusicWork({
  library,
  isAdministrator,
  onCreated,
  onClose,
}: Readonly<{
  library: Pick<LibraryActions, "create" | "search">;
  isAdministrator: boolean;
  /** Opens the new work. */
  onCreated: (id: string) => Promise<void>;
  onClose: () => void;
}>) {
  const online = useOnline();
  const queryClient = useQueryClient();
  const { draft, change, isChanged, isSaving, bar } = useNewRecord(
    {
      blank,
      labels,
      parse,
      refusedField: refusedVersionField,
      create: library.create,
      onCreated: ({ id }) => {
        void queryClient.invalidateQueries({ queryKey: musicWorksKey });
        void queryClient.invalidateQueries({ queryKey: searchKey });
        return onCreated(id);
      },
    },
    true,
  );
  return (
    <ManageArea current="newWork" isAdministrator={isAdministrator}>
      {(title) => (
        <div className="flex flex-col gap-8">
          <PageTitle>{title}</PageTitle>
          {draft && (
            <RecordForm draft={draft} onChange={change} isPage>
              {(field) => (
                <NewWorkInputs
                  field={field}
                  isSaving={isSaving}
                  underTitle={
                    <SameTitles
                      typed={draft.typed.title}
                      search={library.search}
                    />
                  }
                />
              )}
            </RecordForm>
          )}
          {bar && (
            <EditBar
              status={bar.status}
              cancelLabel={bar.cancelLabel}
              doneLabel={bar.doneLabel}
              isSaving={isSaving}
              isDoneDisabled={!online}
              onCancel={onClose}
              onDone={bar.onDone}
            />
          )}
          <ConfirmLeave hasChanges={isChanged} isSaving={isSaving} />
        </div>
      )}
    </ManageArea>
  );
}
