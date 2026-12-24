import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@selah/ui/Badge";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { Button } from "@selah/ui/Button";
import { DetailLayout } from "@selah/ui/DetailLayout";
import { Icon } from "@selah/ui/Icon";
import { Link } from "@selah/ui/Link";
import { SwipePager } from "@selah/ui/SwipePager";
import { Tab, TabList, TabPanel, Tabs } from "@selah/ui/Tabs";
import { ZoomToolbar } from "@selah/ui/ZoomToolbar";
import { ChevronLeft, ChevronRight, Download } from "@selah/ui/icons";
import { useState } from "react";
import { fakePageImage } from "./fakeScore";
import { nothing, page } from "./page";
import { version, work } from "./versionPage";

const pages = [1, 2, 3].map((number) => ({ id: String(number), number }));

function FakeReader() {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  return (
    <div className="flex h-svh flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="icon"
            aria-label="上一頁"
            isDisabled={index === 0}
            onPress={() => setIndex(index - 1)}
          >
            <Icon icon={ChevronLeft} />
          </Button>
          <span className="text-fs-sm">{`第 ${index + 1} 頁，共 ${pages.length} 頁`}</span>
          <Button
            variant="icon"
            aria-label="下一頁"
            isDisabled={index === pages.length - 1}
            onPress={() => setIndex(index + 1)}
          >
            <Icon icon={ChevronRight} />
          </Button>
        </div>
        <ZoomToolbar
          label="縮放"
          zoom={zoom}
          onZoomChange={setZoom}
          minZoom={1}
          fitWidthLabel="符合寬度"
          onFitWidth={nothing}
          fitPageLabel="符合頁面"
          onFitPage={() => setZoom(1)}
        />
      </div>
      <div className="min-h-0 flex-1 rounded-sm border border-line bg-paper-soft">
        <SwipePager
          aria-label="頁面"
          items={pages}
          index={index}
          onIndexChange={setIndex}
          pageLabel={(position, count) => `第 ${position} 頁，共 ${count} 頁`}
          hasMarkers={false}
        >
          {({ number }: Readonly<{ number: number }>) => (
            <div className="flex size-full items-center justify-center">
              <img
                src={fakePageImage(1190, number)}
                alt={`第 ${number} 頁`}
                className="max-h-full max-w-full"
              />
            </div>
          )}
        </SwipePager>
      </div>
    </div>
  );
}

function FakeFiles() {
  return (
    <ul className="flex flex-col divide-y divide-line border-y border-line">
      {["PDF", "MUSICXML"].map((format) => (
        <li key={format} className="flex items-center gap-3 py-3">
          <span className="flex-1 text-fs-md">五線譜</span>
          <Badge>{format}</Badge>
          <Button variant="secondary">
            <>
              <Icon icon={Download} />
              下載
            </>
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** The design of the score page, with made-up data. */
function Design() {
  return (
    <DetailLayout
      title={work.title}
      presentation="page"
      bar={{
        back: { label: "返回", onPress: nothing },
        children: (
          <Breadcrumbs>
            <Breadcrumb id="library" href="/">
              曲庫
            </Breadcrumb>
            <Breadcrumb id="version" href="/">
              編號 101
            </Breadcrumb>
            <Breadcrumb id="score">樂譜</Breadcrumb>
          </Breadcrumbs>
        ),
      }}
    >
      <article className="flex flex-col gap-6 p-4 sm:p-6">
        <header className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-fs-3xl font-semibold wrap-anywhere">
            {work.title}
          </h1>
          <Link variant="plain" href="/">
            只看歌詞
          </Link>
        </header>
        <Tabs variant="segmented" defaultSelectedKey="staff">
          <TabList aria-label="譜種">
            <Tab id="staff">五線譜</Tab>
            <Tab id="chord">和弦譜</Tab>
          </TabList>
          <TabPanel id="staff">
            <div className="flex flex-col gap-6">
              <FakeReader />
              <FakeFiles />
            </div>
          </TabPanel>
          <TabPanel id="chord">和弦譜</TabPanel>
        </Tabs>
        <p className="text-center text-fs-xs whitespace-pre-line text-ink-mute">
          {version.copyright}
        </p>
      </article>
    </DetailLayout>
  );
}

const meta = {
  title: "Pages/VersionScore",
  component: Design,
  parameters: page.parameters,
  loaders: page.loaders,
} satisfies Meta<typeof Design>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
