import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import {
  Disclosure,
  DisclosureHeader,
  DisclosurePanel,
} from "@selah/ui/Disclosure";
import { Highlight } from "@selah/ui/Highlight";
import { SearchField } from "@selah/ui/SearchField";
import { StateView } from "@selah/ui/StateView";
import { Thumbnail } from "@selah/ui/Thumbnail";
import { screen } from "storybook/test";
import { PageTitle } from "web/ui/PageTitle";
import { page, withMemberShell } from "./page";

const versions = [
  { number: 101, kind: "翻譯", language: "中文（繁體）", key: "E♭" },
  { number: 102, kind: "編曲", language: "中文（繁體）", key: "D" },
  { number: 215, kind: "翻譯", language: "英文", key: "F♯m" },
] as const;

type Hit = Readonly<{
  title: string;
  subtitle: string | null;
  versions: readonly (typeof versions)[number][];
}>;

const hits: readonly Hit[] = [
  { title: "示範詩歌一", subtitle: "A Sample Hymn", versions },
  {
    title: "標題很長的示範詩歌，用來確認窄的畫面會換行而不會超出畫面的寬度",
    subtitle: null,
    versions: versions.slice(0, 1),
  },
  { title: "🎵".repeat(200), subtitle: "示範", versions: versions.slice(2) },
];

type ResultCardProps = Readonly<{ hit: Hit; text: string }>;

function ResultCard({ hit, text }: ResultCardProps) {
  return (
    <Card padding="none">
      <div className="flex flex-col gap-1 p-5">
        <h2 className="font-serif text-fs-xl wrap-anywhere text-ink">
          <Highlight text={hit.title} match={text} />
        </h2>
        {hit.subtitle === null ? null : (
          <p className="text-fs-sm wrap-anywhere text-ink-mute">
            <Highlight text={hit.subtitle} match={text} />
          </p>
        )}
      </div>
      <div>
        {["中文（繁體）", "英文"].map((language) => {
          const group = hit.versions.filter(
            (version) => version.language === language,
          );
          return group.length === 0 ? null : (
            <Disclosure key={language} defaultExpanded>
              <DisclosureHeader>{language}</DisclosureHeader>
              <DisclosurePanel>
                <ul className="flex flex-col divide-y divide-line">
                  {group.map(({ number, kind, key }) => (
                    <li key={number} className="flex items-center gap-3 py-3">
                      <Thumbnail text={kind.slice(0, 1)} />
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span>{`編號 ${number}`}</span>
                        <span className="text-fs-xs text-ink-mute">{kind}</span>
                      </div>
                      <span className="font-mono text-fs-md">{key}</span>
                    </li>
                  ))}
                </ul>
              </DisclosurePanel>
            </Disclosure>
          );
        })}
      </div>
    </Card>
  );
}

type SearchDesignProps = Readonly<{
  text: string;
  state: "results" | "loading" | "empty" | "error" | "offline";
}>;

/** The design of the search screen, made of components with fake data. */
function SearchDesign({ text, state }: SearchDesignProps) {
  const isOffline = state === "offline";
  return (
    <>
      <search className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <SearchField
            label="搜尋曲庫"
            isLabelHidden
            placeholder="標題、副標題或編號"
            defaultValue={text}
            isDisabled={isOffline}
            description={isOffline ? "搜尋需要連線。" : undefined}
          />
        </div>
        <Button isDisabled={isOffline}>搜尋</Button>
      </search>
      <PageTitle>{`「${text}」的搜尋結果`}</PageTitle>
      {state === "loading" && <StateView state="loading" title="搜尋中…" />}
      {state === "empty" && (
        <StateView
          state="empty"
          variant="page"
          title={`找不到「${text}」`}
          description="試試標題中的其他文字，或輸入編號。"
        />
      )}
      {(state === "error" || isOffline) && (
        <StateView
          state="error"
          title="無法連線到 selah。請檢查連線後再試一次。"
          action={<Button variant="secondary">再試一次</Button>}
        />
      )}
      {state === "results" && (
        <ul className="flex flex-col gap-4">
          {hits.map((hit) => (
            <li key={hit.title}>
              <ResultCard hit={hit} text={text} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const meta = {
  ...page,
  title: "Pages/Search",
  component: SearchDesign,
  decorators: [withMemberShell],
  args: { text: "示範", state: "results" },
  play: async () => {
    await screen.findByRole("heading", { level: 1 });
  },
} satisfies Meta<typeof SearchDesign>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Loading: Story = { args: { state: "loading" } };
export const Empty: Story = { args: { state: "empty" } };
export const LoadError: Story = { args: { state: "error" } };
export const Offline: Story = { args: { state: "offline" } };
