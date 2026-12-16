// Lists each component of the design system with its stories and props, from the components manifest that
// `storybook build` writes, so an agent reads them without a running Storybook.
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Prop = Readonly<{
  name: string;
  required: boolean;
  type: Readonly<{ name: string; raw?: string }>;
  description: string;
  defaultValue: Readonly<{ value: string }> | null;
  parent?: Readonly<{ name: string; fileName: string }>;
}>;

export type Component = Readonly<{
  id: string;
  meta: Readonly<{
    displayName: string;
    filePath: string;
    props: Readonly<Record<string, Prop>>;
  }>;
}>;

const STORYBOOK_DIR = "frontend/apps/storybook";
const STATIC_DIR = new URL("../storybook-static/", import.meta.url).pathname;

const fromNpm = (prop: Prop): boolean =>
  prop.parent?.fileName.includes("/node_modules/") ?? false;

const declaredProp = (prop: Prop): readonly string[] => [
  `  ${prop.name}${prop.required ? "" : "?"}: ${prop.type.raw ?? prop.type.name}${
    prop.defaultValue === null ? "" : ` = ${prop.defaultValue.value}`
  }`,
  ...prop.description
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => `    ${line}`),
];

const inheritedProps = (props: readonly Prop[]): readonly string[] =>
  Object.entries(Object.groupBy(props, (prop) => prop.parent?.name ?? "")).map(
    ([parent, group]: readonly [string, readonly Prop[] | undefined]) =>
      `  from ${parent} of an npm package: ${(group ?? []).map((prop) => prop.name).join(", ")}`,
  );

export const describeComponent = (
  { meta }: Component,
  stories: readonly string[],
): string => {
  const props = Object.values(meta.props);
  return [
    `${meta.displayName}: ${join(STORYBOOK_DIR, meta.filePath)}`,
    `  stories: ${stories.join(", ")}`,
    ...props.filter((prop) => !fromNpm(prop)).flatMap(declaredProp),
    ...inheritedProps(props.filter(fromNpm)),
  ].join("\n");
};

const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(join(STATIC_DIR, file), "utf8"));

const componentOf = (id: string): Component | undefined => {
  const docgen = Reflect.get(
    Object(readJson(`services/core/docgen/${id}.json`)),
    "components",
  );
  const meta: unknown = Reflect.get(
    Object(Reflect.get(Object(docgen), id)),
    "reactComponentMeta",
  );
  return meta === undefined ? undefined : { id, meta: Object(meta) };
};

if (import.meta.main) {
  const storyIds = Object.keys(
    Object(Reflect.get(Object(readJson("index.json")), "entries")),
  );
  const ids = Object.keys(
    Object(
      Reflect.get(Object(readJson("manifests/components.json")), "components"),
    ),
  );
  console.log(
    ids
      .map(componentOf)
      .filter((component) => component !== undefined)
      .map((component) =>
        describeComponent(
          component,
          storyIds.filter((story) => story.startsWith(`${component.id}--`)),
        ),
      )
      .join("\n\n"),
  );
}
