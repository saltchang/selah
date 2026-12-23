// The screen design of the deletion of a work or a version, and of the form that adds a version, with made-up data
// and without logic.
import { AlertDialog } from "@selah/ui/AlertDialog";
import { Banner } from "@selah/ui/Banner";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { DetailLayout } from "@selah/ui/DetailLayout";
import { Form } from "@selah/ui/Form";
import { Link } from "@selah/ui/Link";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { TextField } from "@selah/ui/TextField";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactElement } from "react";
import { PageTitle } from "web/ui/PageTitle";
import { nothing, page } from "./page";

const title = "示範詩歌一";

function Work({ failure }: Readonly<{ failure: string | null }>) {
  return (
    <>
      {failure === null ? null : (
        <div className="px-6 pt-6">
          <Banner tone="danger">{failure}</Banner>
        </div>
      )}
      <article className="flex flex-col gap-8 p-6">
        <PageTitle>{title}</PageTitle>
        <section className="flex flex-col gap-3">
          <SectionHeading title="版本" size="label" />
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {[101, 102].map((number) => (
              <li key={number} className="py-3">
                <Link href={`/versions/v${number}`}>{`編號 ${number}`}</Link>
              </li>
            ))}
          </ul>
          <Button variant="dashed">新增版本</Button>
        </section>
      </article>
    </>
  );
}

function NewVersion() {
  return (
    <div className="p-6">
      <Form>
        <SectionHeading title="新增版本" />
        <TextField
          label="編號"
          isMono
          description="不填時，selah 使用最大的編號加 1。"
        />
        <Select label="版本類型" defaultValue="translation">
          <Option id="translation">語言版本</Option>
        </Select>
        <Select label="語言" defaultValue="none">
          <Option id="none">未填寫</Option>
        </Select>
        <TextField label="調性" isMono />
        <TextField label="拍號" isMono />
        <TextField label="BPM" isMono />
        <TextField label="版權聲明" multiline />
        <SectionHeading title="歌詞" size="label" level={3} />
        <Button variant="dashed">新增段落</Button>
      </Form>
    </div>
  );
}

type DesignProps = Readonly<{
  isAdding: boolean;
  /** Only an administrator can delete. */
  canDelete: boolean;
  failure: string | null;
  children: Readonly<ReactElement> | null;
}>;

function Design({ isAdding, canDelete, failure, children }: DesignProps) {
  return (
    <>
      <DetailLayout
        presentation="page"
        title={title}
        bar={{
          back: { label: "返回", onPress: nothing },
          children: (
            <Breadcrumbs>
              <Breadcrumb href="/">曲庫</Breadcrumb>
              <Breadcrumb>{title}</Breadcrumb>
            </Breadcrumbs>
          ),
          actions: (
            <>
              {canDelete ? <Button variant="ghost">刪除</Button> : null}
              <Button variant="ghost">編輯</Button>
            </>
          ),
        }}
        {...(isAdding
          ? {
              edit: {
                status: "還沒有輸入內容",
                cancelLabel: "取消",
                doneLabel: "新增版本",
                onDone: nothing,
                hasChanges: false,
                onDiscard: nothing,
                discardTitle: "放棄變更？",
                discardMessage: "尚未儲存的變更會消失。",
                discardLabel: "放棄變更",
                keepLabel: "繼續編輯",
              },
            }
          : {})}
      >
        {isAdding ? <NewVersion /> : <Work failure={failure} />}
      </DetailLayout>
      {children}
    </>
  );
}

const question = (name: string, consequence: string) => (
  <AlertDialog
    isOpen
    title={`刪除「${name}」？`}
    actionLabel="刪除"
    cancelLabel="取消"
    onAction={nothing}
    variant="danger"
  >
    {consequence}
  </AlertDialog>
);

const settled = () => Promise.resolve();

const meta = {
  ...page,
  title: "Pages/RecordChanges",
  component: Design,
  args: { isAdding: false, canDelete: true, failure: null, children: null },
} satisfies Meta<typeof Design>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Editor: Story = { args: { canDelete: false } };

export const AddVersion: Story = { args: { isAdding: true }, play: settled };

export const DeleteWorkQuestion: Story = {
  args: {
    children: question(
      title,
      "作品的 2 個版本、歌詞與樂譜檔會一起刪除，而且不能復原。",
    ),
  },
  play: settled,
};

export const DeleteVersionQuestion: Story = {
  args: {
    children: question(
      `${title}，編號 101`,
      "版本的歌詞與樂譜檔會一起刪除，而且不能復原。",
    ),
  },
  play: settled,
};

export const DeleteFailed: Story = {
  args: { failure: "無法連上 selah。請檢查網路連線後再試一次。" },
};
