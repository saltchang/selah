// The screen design of /works/new, with made-up data and without logic.
import { AlertDialog } from "@selah/ui/AlertDialog";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { Card } from "@selah/ui/Card";
import { EditBar } from "@selah/ui/EditBar";
import { Form } from "@selah/ui/Form";
import { Link } from "@selah/ui/Link";
import { Plus, Users } from "@selah/ui/icons";
import { ManageLayout } from "@selah/ui/ManageLayout";
import { Option } from "@selah/ui/Option";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { Select } from "@selah/ui/Select";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactElement, ReactNode } from "react";
import { PageTitle } from "web/ui/PageTitle";
import { Shell } from "web/ui/Shell";
import { nothing, page } from "./page";

function SameTitle() {
  return (
    <section
      aria-label="標題相同的作品"
      className="flex flex-col gap-2 border-y border-line py-3"
    >
      <SectionHeading title="標題相同的作品" size="label" level={3} />
      <Link href="/works/w1">示範詩歌一</Link>
    </section>
  );
}

type WorkProps = Readonly<{
  title: string;
  sameTitle: Readonly<ReactElement> | null;
}>;

function WorkCard({ title, sameTitle }: WorkProps) {
  return (
    <Card>
      <div className="flex flex-col gap-5">
        <SectionHeading title="作品" />
        <TextField
          label="標題"
          variant="title"
          isRequired
          defaultValue={title}
        />
        {sameTitle}
        <TextField label="副標題" />
        <TextField label="年份" isMono />
        <TextField label="背景說明" multiline />
        <TextField label="詮釋說明" multiline />
      </div>
    </Card>
  );
}

function VersionCard() {
  return (
    <Card>
      <div className="flex flex-col gap-5">
        <SectionHeading title="第一個版本" />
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
      </div>
    </Card>
  );
}

function Design({
  title,
  sameTitle,
  children = null,
}: WorkProps & Readonly<{ children?: Readonly<ReactElement> | null }>) {
  return (
    <ManageLayout
      navigationLabel="管理"
      menuLabel="選單"
      items={[
        { id: "members", label: "成員", href: "/admin/members", icon: Users },
        { id: "newWork", label: "新增作品", href: "/works/new", icon: Plus },
      ]}
      currentId="newWork"
      header={
        <Breadcrumbs>
          <Breadcrumb>管理</Breadcrumb>
          <Breadcrumb>新增作品</Breadcrumb>
        </Breadcrumbs>
      }
    >
      <div className="flex flex-col gap-8">
        <PageTitle>新增作品</PageTitle>
        <Form>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <WorkCard title={title} sameTitle={sameTitle} />
            <VersionCard />
          </div>
        </Form>
        <EditBar
          status={title === "" ? "還沒有輸入內容" : "作品尚未建立"}
          cancelLabel="取消"
          doneLabel="建立作品"
          onCancel={nothing}
          onDone={nothing}
        />
      </div>
      {children}
    </ManageLayout>
  );
}

const meta = {
  ...page,
  title: "Pages/NewMusicWork",
  component: Design,
  decorators: [
    (Story: () => ReactNode) => (
      <Shell onUnauthenticated={nothing} actions={null} isManagePage>
        <>{Story()}</>
      </Shell>
    ),
  ],
  args: { title: "示範詩歌一", sameTitle: <SameTitle /> },
} satisfies Meta<typeof Design>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Untouched: Story = { args: { title: "", sameTitle: null } };

export const Loading: Story = {
  args: {
    sameTitle: (
      <StateView
        state="loading"
        variant="row"
        title="正在尋找標題相同的作品…"
      />
    ),
  },
};

export const LoadFailed: Story = {
  args: {
    sameTitle: (
      <StateView
        state="error"
        variant="row"
        title="selah 無法檢查標題相同的作品。"
      />
    ),
  },
};

export const Empty: Story = {
  args: {
    title: "示範新詩歌",
    sameTitle: (
      <StateView state="empty" variant="row" title="沒有標題相同的作品。" />
    ),
  },
};

/** The question before a deletion, which the screens of a work and of a version ask. */
export const DeleteQuestion: Story = {
  args: {
    children: (
      <AlertDialog
        isOpen
        title="刪除「示範詩歌一」？"
        actionLabel="刪除"
        cancelLabel="取消"
        onAction={nothing}
        variant="danger"
      >
        作品的 2 個版本、歌詞與樂譜檔會一起刪除，而且不能復原。
      </AlertDialog>
    ),
  },
  play: () => Promise.resolve(),
};
