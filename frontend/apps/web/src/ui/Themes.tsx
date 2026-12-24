import { useLingui } from "@lingui/react";
import { parseThemeName, type Theme } from "@selah/core/domain/link";
import { Button } from "@selah/ui/Button";
import { ComboBox } from "@selah/ui/ComboBox";
import { Form } from "@selah/ui/Form";
import { Link } from "@selah/ui/Link";
import { Option } from "@selah/ui/Option";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  LinkSection,
  LoadingRow,
  RemoveButton,
  useFocusOnRefusal,
  type LinkEdit,
} from "./LinkSection";
import { linkLabels } from "./linkLabels";
import {
  loaded,
  workLinksKey,
  type LinksOfWork,
  type WorkLinkActions,
} from "./queries";

const messages = {
  field: /*i18n*/ { id: "library.themes.field", message: "Add a theme" },
  hint: /*i18n*/ {
    id: "library.themes.hint",
    message: "Choose a theme, or type a new one.",
  },
  invalid: /*i18n*/ {
    id: "library.themes.invalid",
    message: "Enter a theme of 1 to 50 characters.",
  },
  add: /*i18n*/ { id: "library.themes.add", message: "Add" },
};

/** The works that have the theme. */
export const themeHref = (name: string): string =>
  `/search?${new URLSearchParams({ theme: name }).toString()}`;

/** The name of a theme, which opens the works that have it. */
export function ThemeLink({ name }: Readonly<{ name: string }>) {
  return (
    <Link variant="chip" href={themeHref(name)}>
      {name}
    </Link>
  );
}

function ThemeForm({
  workId,
  links,
  current,
  edit,
}: Readonly<{
  workId: string;
  links: WorkLinkActions;
  current: readonly Theme[];
  edit: LinkEdit;
}>) {
  const { _ } = useLingui();
  const [typed, setTyped] = useState("");
  const [isInvalid, setInvalid] = useState(false);
  const [refusals, setRefusals] = useState(0);
  const form = useFocusOnRefusal(refusals);
  // Without the themes, such as after an error, the member still types the name of one.
  const { data: themes = [], isFetched } = useQuery({
    queryKey: [...workLinksKey, "allThemes"],
    queryFn: () => loaded(links.themes()),
  });
  const offered = themes.filter(
    ({ id }) => !current.some((theme) => theme.id === id),
  );
  const submit = async () => {
    const name = parseThemeName(typed);
    if (name === null) {
      setInvalid(true);
      setRefusals(refusals + 1);
      return;
    }
    if (await edit.add(name, () => links.addTheme(workId, name)))
      setTyped((latest) => (latest === typed ? "" : latest));
  };
  // The list of a ComboBox without options does not open.
  if (!isFetched) return <LoadingRow section={_(linkLabels.themes)} />;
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
          label={_(messages.field)}
          description={_(messages.hint)}
          errorMessage={_(messages.invalid)}
          isInvalid={isInvalid}
          allowsCustomValue
          defaultItems={offered}
          inputValue={typed}
          onInputChange={(text) => {
            setTyped(text);
            setInvalid(false);
          }}
        >
          {({ id, name }) => <Option id={id}>{name}</Option>}
        </ComboBox>
        <div>
          <Button type="submit" variant="secondary">
            {_(messages.add)}
          </Button>
        </div>
      </Form>
    </div>
  );
}

/** The themes of a work. */
export function Themes({ workId, links, canChange }: LinksOfWork) {
  return (
    <LinkSection
      title={linkLabels.themes}
      queryKey={[...workLinksKey, "themes", workId]}
      load={() => links.themesOf(workId)}
      canChange={canChange}
      list={(themes, edit) => (
        <ul className="flex flex-wrap gap-3">
          {themes.map(({ id, name }) => (
            <li key={id} className="flex items-center gap-2">
              <ThemeLink name={name} />
              {edit && (
                <RemoveButton
                  name={name}
                  onPress={() =>
                    void edit.remove(name, () => links.removeTheme(workId, id))
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
      form={(themes, edit) => (
        <ThemeForm workId={workId} links={links} current={themes} edit={edit} />
      )}
    />
  );
}
