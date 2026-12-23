import type { Meta, StoryObj } from "@storybook/react-vite";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { ComboBox } from "@selah/ui/ComboBox";
import { DetailLayout } from "@selah/ui/DetailLayout";
import { Highlight } from "@selah/ui/Highlight";
import { Link } from "@selah/ui/Link";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { StateView } from "@selah/ui/StateView";
import { Thumbnail } from "@selah/ui/Thumbnail";
import type { ReactElement } from "react";
import { screen } from "storybook/test";
import { nothing, page } from "./page";

const longName =
  "名稱很長的示範人物，用來確認窄的畫面會換行而不會超出畫面的寬度";
const people = [
  { id: "p1", name: "示範作者甲" },
  { id: "p2", name: "Sample Author" },
  { id: "p3", name: longName },
] as const;

type Person = (typeof people)[number];
type State = "content" | "loading" | "empty" | "error";

const retry = <Button variant="secondary">再試一次</Button>;

type StateRowProps = Readonly<{
  state: Exclude<State, "content">;
  empty: string;
}>;

function StateRow({ state, empty }: StateRowProps) {
  if (state === "loading")
    return <StateView state="loading" variant="row" title="載入署名…" />;
  if (state === "empty")
    return <StateView state="empty" variant="row" title={empty} />;
  return (
    <StateView
      state="error"
      variant="row"
      title="無法連線到 selah。請檢查連線後再試一次。"
      action={retry}
    />
  );
}

type RoleCredits = Readonly<{ role: string; people: readonly Person[] }>;
const credits: readonly RoleCredits[] = [
  { role: "作詞", people: people.slice(0, 2) },
  { role: "作曲", people: people.slice(2) },
];

function CreditList({ isEditing }: Readonly<{ isEditing: boolean }>) {
  return (
    <dl className="flex flex-col divide-y divide-line border-y border-line">
      {credits.map(({ role, people: credited }: RoleCredits) => (
        <div key={role} className="flex flex-col gap-1 py-3">
          <dt className="text-fs-xs text-ink-mute">{role}</dt>
          {credited.map(({ id, name }: Person) => (
            <dd key={id} className="flex items-center gap-3 wrap-anywhere">
              <span className="min-w-0 flex-1">
                <Link href={`/people/${id}`}>{name}</Link>
              </span>
              {isEditing ? (
                <Button
                  variant="danger-text"
                  aria-label={`移除${role}：${name}`}
                >
                  移除
                </Button>
              ) : null}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

function AddCredit() {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
      <Select label="署名角色" defaultValue="lyricist">
        <Option id="lyricist">作詞</Option>
        <Option id="composer">作曲</Option>
      </Select>
      <div className="min-w-0 flex-1">
        <ComboBox label="人物" defaultInputValue="示範" items={people}>
          {({ id, name }: Person) => <Option id={id}>{name}</Option>}
        </ComboBox>
      </div>
      <Button>加入</Button>
    </div>
  );
}

type CreditsProps = Readonly<{ state: State; isEditing: boolean }>;

function Credits({ state, isEditing }: CreditsProps) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <SectionHeading title="署名" size="label" />
        <Button variant="ghost">{isEditing ? "完成" : "編輯署名"}</Button>
      </div>
      {state === "content" ? (
        <CreditList isEditing={isEditing} />
      ) : (
        <StateRow state={state} empty="還沒有署名。" />
      )}
      {isEditing ? <AddCredit /> : null}
    </section>
  );
}

const works = [
  { id: "w1", title: "示範詩歌一" },
  {
    id: "w2",
    title: "標題很長的示範詩歌，用來確認窄的畫面會換行而不會超出畫面的寬度",
  },
] as const;

function PersonCredits() {
  return (
    <div className="flex flex-col gap-8">
      {["作詞", "翻譯"].map((role) => (
        <section key={role} className="flex flex-col gap-2">
          <SectionHeading title={role} />
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {works.map(({ id, title }) => (
              <li key={id} className="flex flex-col gap-1 py-3 wrap-anywhere">
                <Link href={`/works/${id}`}>{title}</Link>
                {role === "翻譯" ? (
                  <span className="text-fs-xs text-ink-mute">
                    編號 101 · 翻譯版本 · 中文（繁體）
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

type FrameProps = Readonly<{
  title: string;
  parent: string;
  children: Readonly<ReactElement>;
}>;

function Frame({ title, parent, children }: FrameProps) {
  return (
    <DetailLayout
      presentation="page"
      title={title}
      bar={{
        back: { label: "返回", onPress: nothing },
        children: (
          <Breadcrumbs>
            <Breadcrumb id="parent" href="/">
              {parent}
            </Breadcrumb>
            <Breadcrumb id="record">{title}</Breadcrumb>
          </Breadcrumbs>
        ),
        actions: <Button variant="ghost">編輯</Button>,
      }}
    >
      <article className="flex flex-col gap-8 p-6">
        <h1 className="text-fs-3xl font-semibold wrap-anywhere">{title}</h1>
        {children}
      </article>
    </DetailLayout>
  );
}

function FoundPeople() {
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading title="人物" />
      <ul className="grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
        {people.map(({ id, name }) => (
          <li
            key={id}
            className="flex items-center gap-3 border-b border-line py-3"
          >
            <Thumbnail text={name.slice(0, 1)} shape="circle" tone="neutral" />
            <span className="min-w-0 flex-1 wrap-anywhere">
              <Link href={`/people/${id}`}>
                <Highlight text={name} match="示範" />
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type PersonDesignProps = Readonly<{
  screen: "person" | "credits" | "search";
  state: State;
  isEditing: boolean;
}>;

/** The design of the person page, of the credits of a record and of the people that a search finds, with fake data. */
function PersonDesign({ screen: shown, state, isEditing }: PersonDesignProps) {
  if (shown === "search")
    return (
      <>
        <h1 className="text-fs-3xl font-semibold">「示範」的搜尋結果</h1>
        <FoundPeople />
      </>
    );
  if (shown === "credits")
    return (
      <Frame title="示範詩歌一" parent="曲庫">
        <Credits state={state} isEditing={isEditing} />
      </Frame>
    );
  return (
    <Frame title={people[0].name} parent="曲庫">
      {state === "content" ? (
        <PersonCredits />
      ) : (
        <StateRow state={state} empty="還沒有署名的作品。" />
      )}
    </Frame>
  );
}

const meta = {
  ...page,
  title: "Pages/Person",
  component: PersonDesign,
  args: { screen: "person", state: "content", isEditing: false },
  play: async () => {
    await screen.findByRole("heading", { level: 1 });
  },
} satisfies Meta<typeof PersonDesign>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { state: "loading" } };
export const Empty: Story = { args: { state: "empty" } };
export const LoadError: Story = { args: { state: "error" } };
export const Credited: Story = { args: { screen: "credits" } };
export const EditingCredits: Story = {
  args: { screen: "credits", isEditing: true },
};
export const EditingNoCredits: Story = {
  args: { screen: "credits", isEditing: true, state: "empty" },
};
export const CreditsLoading: Story = {
  args: { screen: "credits", state: "loading" },
};
export const CreditsError: Story = {
  args: { screen: "credits", state: "error" },
};
export const FoundInSearch: Story = { args: { screen: "search" } };
