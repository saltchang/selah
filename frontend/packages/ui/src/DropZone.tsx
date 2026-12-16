// Based on starters/tailwind/src/DropZone.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, the `block` and `inline` variants, a button that opens the file picker, and the list of
// the chosen files with a remove button for each; no className or style.
import { FileUp, X } from "lucide-react";
import {
  DropZone as AriaDropZone,
  type DropZoneRenderProps,
  FileTrigger,
  type FileDropItem,
  Text,
} from "react-aria-components";
import { useId } from "react";
import { tv } from "tailwind-variants";
import { Button } from "./Button";
import { ErrorText } from "./Field";
import { Icon } from "./Icon";

export type DropZoneProps = Readonly<{
  /** The text in the drop zone, such as "Drop a PDF here". */
  label: string;
  /** The text of the button that opens the file picker. */
  chooseLabel: string;
  /** The name a screen reader reads for the remove button of a file, such as `Remove ${name}`. */
  removeLabel: (fileName: string) => string;
  /** The chosen files. */
  files: readonly Readonly<File>[];
  /** Called with every chosen file after a file is added or removed. */
  onFilesChange: (files: readonly Readonly<File>[]) => void;
  /** MIME types the drop zone accepts, such as `application/pdf`. Without it, it accepts every type. */
  acceptedFileTypes?: readonly string[];
  /** Whether the drop zone keeps more than one file. Without it, a new file replaces the chosen one. */
  allowsMultiple?: boolean;
  /**
   * - `block`: a large area, for a form whose main input is a file.
   * - `inline`: one row, for a file beside other fields.
   * @default 'block'
   */
  variant?: "block" | "inline";
  /** Disables dropping, choosing and removing files. */
  isDisabled?: boolean;
  /** The error message, such as when a form needs a file and none is chosen. */
  errorMessage?: string;
}>;

const zone = tv({
  base: "flex items-center gap-3 rounded-sm border-2 border-dashed border-ink-faint bg-card font-sans text-fs-xs text-ink-mute outline-focus outline-offset-2 transition forced-colors:border-[ButtonBorder]",
  variants: {
    variant: {
      block: "min-h-32 flex-col justify-center p-6 text-center",
      inline: "min-h-hit-min flex-row justify-between py-1 ps-4 pe-1",
    },
    isFocusVisible: { true: "outline-2", false: "outline-0" },
    isInvalid: { true: "border-danger forced-colors:border-[Mark]" },
    isDropTarget: {
      true: "border-solid border-primary bg-selected forced-colors:border-[Highlight]",
    },
  },
});

const accepts =
  (types: readonly string[] | undefined) => (file: Readonly<File>) =>
    types === undefined || types.includes(file.type);

// A dropped item. Only a file has getFile; text and folders do not.
type Dropped = Readonly<
  { kind: string } & Partial<Pick<FileDropItem, "getFile">>
>;

export function DropZone({
  label,
  chooseLabel,
  removeLabel,
  files,
  onFilesChange,
  acceptedFileTypes,
  allowsMultiple = false,
  variant = "block",
  isDisabled = false,
  errorMessage,
}: DropZoneProps) {
  const errorId = useId();
  const chooseId = useId();
  const isInvalid = errorMessage !== undefined;
  const add = (added: readonly Readonly<File>[]) => {
    const accepted = added.filter(accepts(acceptedFileTypes));
    if (accepted.length === 0) return;
    onFilesChange(
      allowsMultiple ? [...files, ...accepted] : accepted.slice(0, 1),
    );
  };
  const onDrop = async ({ items }: Readonly<{ items: readonly Dropped[] }>) =>
    add(
      await Promise.all(
        items.flatMap((item) =>
          item.getFile === undefined ? [] : [item.getFile()],
        ),
      ),
    );
  return (
    <div className="flex flex-col gap-2 font-sans">
      <AriaDropZone
        onDrop={onDrop}
        isDisabled={isDisabled}
        className={(renderProps: Readonly<DropZoneRenderProps>) =>
          zone({ ...renderProps, variant, isInvalid })
        }
      >
        {variant === "block" ? <Icon icon={FileUp} /> : null}
        <Text slot="label">{label}</Text>
        <FileTrigger
          acceptedFileTypes={
            acceptedFileTypes === undefined ? undefined : [...acceptedFileTypes]
          }
          allowsMultiple={allowsMultiple}
          onSelect={(list: Readonly<ArrayLike<Readonly<File>>> | null) =>
            add(Array.from(list ?? []))
          }
        >
          <Button
            id={chooseId}
            variant="secondary"
            isDisabled={isDisabled}
            aria-describedby={isInvalid ? errorId : undefined}
          >
            {chooseLabel}
          </Button>
        </FileTrigger>
      </AriaDropZone>
      {isInvalid ? <ErrorText id={errorId}>{errorMessage}</ErrorText> : null}
      <ChosenFiles
        files={files}
        removeLabel={removeLabel}
        isDisabled={isDisabled}
        onRemove={(index) => {
          onFilesChange(files.toSpliced(index, 1));
          // The removed file's button leaves the page, so focus goes to the button that adds a file.
          document.getElementById(chooseId)?.focus();
        }}
      />
    </div>
  );
}

function ChosenFiles({
  files,
  removeLabel,
  isDisabled,
  onRemove,
}: Pick<DropZoneProps, "files" | "removeLabel" | "isDisabled"> &
  Readonly<{ onRemove: (index: number) => void }>) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-col">
      {files.map((file, index) => (
        <li
          key={`${file.name}-${file.lastModified}-${file.size}`}
          className="flex min-h-hit-min items-center gap-2 border-b border-line ps-3 text-fs-xs text-ink"
        >
          <span className="flex-1 truncate">{file.name}</span>
          <Button
            variant="icon"
            aria-label={removeLabel(file.name)}
            isDisabled={isDisabled}
            onPress={() => onRemove(index)}
          >
            <Icon icon={X} />
          </Button>
        </li>
      ))}
    </ul>
  );
}
