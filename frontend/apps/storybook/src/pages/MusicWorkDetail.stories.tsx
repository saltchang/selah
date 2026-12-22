// The screen design of the work's detail page (#110), with made-up data and no production code.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AppShell } from "@selah/ui/AppShell";
import { Banner } from "@selah/ui/Banner";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { DetailLayout, type DetailLayoutProps } from "@selah/ui/DetailLayout";
import { Form } from "@selah/ui/Form";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import { nothing, page } from "./page";

const work = {
  title: "示範詩歌一",
  subtitle: "A Sample Hymn",
  year: 1779,
  catalogNumbers: [101, 102, 215],
  background:
    "這是示範的背景說明，第一段寫作品的由來。\n\n第二段寫作者的生平。<b>標籤</b>顯示為文字。",
  interpretation: "這是示範的詮釋說明，寫這件作品要表達的內容。",
};

type State =
  "read" | "viewer" | "sparse" | "offline" | "editing" | "invalid" | "stale";

type DesignProps = Readonly<{
  presentation: DetailLayoutProps["presentation"];
  state: State;
}>;

function Text({ title, text }: Readonly<{ title: string; text: string }>) {
  return (
    <section className="flex flex-col gap-2">
      <SectionHeading title={title} size="label" />
      <p className="text-fs-md whitespace-pre-line text-ink-soft">{text}</p>
    </section>
  );
}

function Missing({ title, state }: Readonly<{ title: string; state: State }>) {
  return (
    <section className="flex flex-col gap-2">
      <SectionHeading title={title} size="label" />
      <StateView
        state="empty"
        variant="row"
        title={state === "offline" ? `${title}需要連線。` : `還沒有${title}。`}
      />
    </section>
  );
}

function Record({ state }: Readonly<{ state: State }>) {
  const hasDetails = state !== "sparse" && state !== "offline";
  return (
    <article className="flex flex-col gap-8 p-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-fs-3xl font-semibold wrap-anywhere">
          {work.title}
        </h1>
        {hasDetails ? (
          <>
            <p className="text-fs-md text-ink-soft italic">{work.subtitle}</p>
            <dl className="flex gap-2 text-fs-sm">
              <dt className="text-ink-mute">年份</dt>
              <dd>{work.year}</dd>
            </dl>
          </>
        ) : null}
      </header>
      <section className="flex flex-col gap-2">
        <SectionHeading title="版本" size="label" />
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {work.catalogNumbers.map((number) => (
            <li key={number} className="py-3 text-fs-md">
              編號 {number}
            </li>
          ))}
        </ul>
      </section>
      {hasDetails ? (
        <>
          <Text title="背景說明" text={work.background} />
          <Text title="詮釋說明" text={work.interpretation} />
        </>
      ) : (
        <>
          <Missing title="背景說明" state={state} />
          <Missing title="詮釋說明" state={state} />
        </>
      )}
    </article>
  );
}

function Fields({ state }: Readonly<{ state: State }>) {
  const isInvalid = state === "invalid";
  return (
    <div className="p-6">
      <Form>
        {state === "stale" ? (
          <Banner tone="danger">
            <div className="flex flex-col items-start gap-3">
              <p>
                這件作品已被修改，你的修改沒有儲存。重新載入會顯示最新的內容，並捨棄你的修改。
              </p>
              <Button variant="secondary">重新載入</Button>
            </div>
          </Banner>
        ) : null}
        <TextField
          label="標題"
          variant="title"
          isRequired
          defaultValue={isInvalid ? "" : work.title}
          isInvalid={isInvalid}
          errorMessage="請輸入 1 到 200 個字元的標題。"
        />
        <TextField label="副標題" defaultValue={work.subtitle} />
        <TextField
          label="年份"
          isMono
          defaultValue={isInvalid ? "17 世紀" : String(work.year)}
          isInvalid={isInvalid}
          errorMessage="請輸入 1 到 9999 的整數。"
        />
        <TextField
          label="背景說明"
          multiline
          defaultValue={work.background}
          description="空一行可以分段。"
        />
        <TextField
          label="詮釋說明"
          multiline
          defaultValue={work.interpretation}
        />
      </Form>
    </div>
  );
}

function Design({ presentation, state }: DesignProps) {
  const isEditing = ["editing", "invalid", "stale"].includes(state);
  const layout: Omit<DetailLayoutProps, "presentation"> = {
    title: work.title,
    bar: {
      back:
        presentation === "page"
          ? { label: "返回", onPress: nothing }
          : undefined,
      children: (
        <Breadcrumbs>
          <Breadcrumb id="library" href="/">
            曲庫
          </Breadcrumb>
          <Breadcrumb id="work">{work.title}</Breadcrumb>
        </Breadcrumbs>
      ),
      actions:
        state === "viewer" ? null : (
          <Button variant="ghost" isDisabled={state === "offline"}>
            編輯
          </Button>
        ),
    },
    edit: isEditing
      ? {
          status: "有尚未儲存的修改",
          cancelLabel: "取消",
          doneLabel: "儲存",
          onDone: nothing,
          isDoneDisabled: state === "stale",
          hasChanges: true,
          onDiscard: nothing,
          discardTitle: "放棄修改？",
          discardMessage: "尚未儲存的修改會消失。",
          discardLabel: "放棄",
          keepLabel: "繼續編輯",
        }
      : undefined,
    children: isEditing ? <Fields state={state} /> : <Record state={state} />,
  };
  return (
    <AppShell
      offlineMessage={
        state === "offline" ? "目前離線。連線後才能修改作品。" : undefined
      }
    >
      <main>
        {presentation === "page" ? (
          <DetailLayout {...layout} presentation="page" />
        ) : (
          <DetailLayout
            {...layout}
            presentation="panel"
            isOpen
            onOpenChange={nothing}
            closeLabel="關閉"
          />
        )}
      </main>
    </AppShell>
  );
}

const meta = {
  title: "Pages/MusicWorkDetail",
  component: Design,
  parameters: page.parameters,
  args: { presentation: "page", state: "read" },
} satisfies Meta<typeof Design>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Panel: Story = { args: { presentation: "panel" } };
export const Viewer: Story = { args: { state: "viewer" } };
export const WithoutDetails: Story = { args: { state: "sparse" } };
export const Offline: Story = { args: { state: "offline" } };
export const Editing: Story = { args: { state: "editing" } };
export const PanelEditing: Story = {
  args: { presentation: "panel", state: "editing" },
};
export const Invalid: Story = { args: { state: "invalid" } };
export const Stale: Story = { args: { state: "stale" } };
