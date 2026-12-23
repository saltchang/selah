// The screen design of the version's detail, with fake data. The client's own screen replaces it.
import { Badge } from "@selah/ui/Badge";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { DetailLayout } from "@selah/ui/DetailLayout";
import { Form } from "@selah/ui/Form";
import { Link } from "@selah/ui/Link";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import { Thumbnail } from "@selah/ui/Thumbnail";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { nothing, page } from "./page";

const music = [
  ["調", "E♭"],
  ["拍號", "3/4"],
  ["BPM", "72"],
] as const;
const facts = [
  ["編號", "101"],
  ["版本類型", "翻譯版本"],
  ["語言", "繁體中文"],
] as const;
const groups = [
  {
    title: "語言版本",
    versions: [
      { number: 101, mark: "譯", meta: "繁體中文", key: "E♭" },
      { number: 102, mark: "譯", meta: "閩南語", key: "D" },
    ],
  },
  {
    title: "編曲版本",
    versions: [
      { number: 215, mark: "編", meta: "編曲版本 · 英文", key: "F" },
      { number: 216, mark: "錄", meta: "錄音版本", key: null },
    ],
  },
] as const;

function VersionRecord() {
  return (
    <article className="flex flex-col gap-8 p-6">
      <header className="flex flex-col gap-4">
        <h1 className="text-fs-3xl font-semibold wrap-anywhere">示範詩歌一</h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-4">
          {music.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="text-fs-xs text-ink-mute">{label}</dt>
              <dd className="font-mono text-fs-2xl">{value}</dd>
            </div>
          ))}
        </dl>
        <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="text-fs-xs text-ink-mute">{label}</dt>
              <dd className="text-fs-md">{value}</dd>
            </div>
          ))}
        </dl>
      </header>
      <section className="flex flex-col gap-2">
        <SectionHeading title="樂譜" size="label" />
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {["五線譜", "和弦譜"].map((type) => (
            <li key={type} className="flex items-center gap-3 py-3">
              <span className="flex-1 text-fs-md">{type}</span>
              <Badge>PDF</Badge>
              <Button variant="secondary" aria-label={`打開樂譜：${type}`}>
                打開樂譜
              </Button>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <SectionHeading title="版權聲明" size="label" />
        <p className="text-fs-sm whitespace-pre-line text-ink-soft">
          {"示範的詞曲版權聲明。\n教會內部使用。"}
        </p>
      </section>
    </article>
  );
}

function VersionFields() {
  return (
    <div className="p-6">
      <Form>
        <TextField
          label="編號"
          isMono
          isRequired
          isInvalid
          defaultValue="102"
          errorMessage="另一個版本已使用這個編號。"
        />
        <Select label="版本類型" defaultValue="translation">
          <Option id="translation">翻譯版本</Option>
          <Option id="arrangement">編曲版本</Option>
          <Option id="recording">錄音版本</Option>
        </Select>
        <Select label="語言" defaultValue="zh-Hant">
          <Option id="none">未填寫</Option>
          <Option id="zh-Hant">繁體中文</Option>
          <Option id="nan">閩南語</Option>
        </Select>
        <TextField label="調" isMono defaultValue="Eb" />
        <TextField label="拍號" isMono defaultValue="3/4" />
        <TextField label="BPM" isMono defaultValue="72" />
        <TextField
          label="版權聲明"
          multiline
          defaultValue="示範的詞曲版權聲明。"
        />
      </Form>
    </div>
  );
}

function VersionGroups() {
  return (
    <article className="flex flex-col gap-8 p-6">
      <h1 className="text-fs-3xl font-semibold">示範詩歌一</h1>
      <section className="flex flex-col gap-4">
        <SectionHeading title="版本" size="label" />
        {groups.map(({ title, versions }) => (
          <section key={title} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <SectionHeading title={title} level={3} />
              <span className="text-fs-xs text-ink-mute">
                {versions.length} 個版本
              </span>
            </div>
            <ul className="flex flex-col divide-y divide-line border-y border-line">
              {versions.map(({ number, mark, meta, key }) => (
                <li key={number} className="flex items-center gap-3 py-3">
                  <Thumbnail text={mark} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link href="/">{`編號 ${number}`}</Link>
                    <span className="text-fs-xs text-ink-mute">{meta}</span>
                  </div>
                  <span className="font-mono text-fs-md">{key}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
    </article>
  );
}

const views = {
  record: <VersionRecord />,
  fields: <VersionFields />,
  groups: <VersionGroups />,
  loading: <StateView state="loading" variant="page" title="正在載入版本…" />,
  error: (
    <StateView
      state="error"
      variant="page"
      title="無法連線到 selah。"
      action={<Button variant="secondary">再試一次</Button>}
    />
  ),
  empty: (
    <StateView state="error" variant="page" title="selah 找不到這個版本。" />
  ),
};

type DesignProps = Readonly<{
  view: keyof typeof views;
  presentation: "page" | "panel";
}>;

function Design({ view, presentation }: DesignProps) {
  const layout = {
    title: "示範詩歌一",
    bar: {
      children: (
        <Breadcrumbs>
          <Breadcrumb id="library" href="/">
            曲庫
          </Breadcrumb>
          <Breadcrumb id="work" href="/">
            示範詩歌一
          </Breadcrumb>
          <Breadcrumb id="version">編號 101</Breadcrumb>
        </Breadcrumbs>
      ),
      actions: view === "record" && <Button variant="ghost">編輯</Button>,
    },
    edit:
      view === "fields"
        ? {
            status: "變更尚未儲存",
            cancelLabel: "取消",
            doneLabel: "儲存",
            onDone: nothing,
            hasChanges: true,
            onDiscard: nothing,
            discardTitle: "放棄變更？",
            discardMessage: "尚未儲存的變更會遺失。",
            discardLabel: "放棄",
            keepLabel: "繼續編輯",
          }
        : undefined,
    children: views[view],
  };
  return presentation === "page" ? (
    <DetailLayout {...layout} presentation="page" />
  ) : (
    <DetailLayout
      {...layout}
      presentation="panel"
      isOpen
      onOpenChange={nothing}
      closeLabel="關閉"
    />
  );
}

const meta = {
  title: "Pages/VersionDetail",
  component: Design,
  decorators: page.decorators,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { view: "record", presentation: "page" },
} satisfies Meta<typeof Design>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Panel: Story = { args: { presentation: "panel" } };
export const Editing: Story = { args: { view: "fields" } };
export const VersionGroupsOfWork: Story = { args: { view: "groups" } };
export const Loading: Story = { args: { view: "loading" } };
export const Failed: Story = { args: { view: "error" } };
export const NotFound: Story = { args: { view: "empty" } };
