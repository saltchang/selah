import type { Meta, StoryObj } from "@storybook/react-vite";
import { ServiceChrome } from "@selah/ui-domain/ServiceChrome";
import {
  ServiceCounter,
  ServiceProgress,
} from "@selah/ui-domain/ServiceProgress";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Icon } from "@selah/ui/Icon";
import { Menu, MenuItem, MenuTrigger } from "@selah/ui/Menu";
import { StateView } from "@selah/ui/StateView";
import { text } from "@selah/ui/storyText";
import { SwipePager } from "@selah/ui/SwipePager";
import { ToggleButton } from "@selah/ui/ToggleButton";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Moon,
  X,
} from "@selah/ui/icons";
import { type ReactElement, useState } from "react";
import { fakePage } from "./fakeScore";

const pages = ["1", "2", "3"].map((id) => ({ id }));

function Sheet({ page }: Readonly<{ page: number }>) {
  return (
    <div className="flex size-full items-center justify-center">
      <img
        className="max-h-full max-w-full"
        alt={text(`第 ${page} 頁`, `Page ${page}`)}
        src={fakePage(1190, page).toDataURL()}
      />
    </div>
  );
}

const pageOf = (page: number, total: number) =>
  text(`第 ${page} 頁，共 ${total} 頁`, `Page ${page} of ${total}`);

function Controls() {
  return (
    <>
      <MenuTrigger>
        <Button variant="secondary">
          <>
            {text("五線譜", "Staff")}
            <Icon icon={ChevronDown} />
          </>
        </Button>
        <Menu
          aria-label={text("譜種", "Score type")}
          selectionMode="single"
          defaultSelectedKeys={["staff"]}
        >
          <MenuItem id="staff">{text("五線譜", "Staff")}</MenuItem>
          <MenuItem id="chord">{text("和弦譜", "Chord")}</MenuItem>
        </Menu>
      </MenuTrigger>
      <ToggleButton
        variant="square"
        aria-label={text("深色主題", "Dark theme")}
      >
        <Icon icon={Moon} />
      </ToggleButton>
    </>
  );
}

type PagesProps = Readonly<{
  index: number;
  onIndexChange: (index: number) => void;
}>;

function Pages({ index, onIndexChange }: PagesProps) {
  const count = pages.length;
  return (
    <div className="flex flex-col gap-2">
      <ServiceProgress
        aria-label={text("樂譜的頁", "Pages")}
        position={index + 1}
        count={count}
        valueText={pageOf(index + 1, count)}
      />
      <div className="flex items-center justify-end gap-2">
        <Button
          variant="icon-square"
          aria-label={text("上一頁", "Previous page")}
          isDisabled={index === 0}
          onPress={() => onIndexChange(index - 1)}
        >
          <Icon icon={ChevronLeft} />
        </Button>
        <ServiceCounter position={index + 1} count={count} />
        <Button
          variant="icon-square"
          aria-label={text("下一頁", "Next page")}
          isDisabled={index === count - 1}
          onPress={() => onIndexChange(index + 1)}
        >
          <Icon icon={ChevronRight} />
        </Button>
      </div>
    </div>
  );
}

type ServiceProps = Readonly<{
  /** What the screen shows in place of the score. */
  state?: Readonly<ReactElement>;
  isNotSaved?: boolean;
}>;

/** The design of service mode for one version, with made-up data. */
function Service({ state, isNotSaved = false }: ServiceProps) {
  const [index, setIndex] = useState(0);
  return (
    <div className="flex h-dvh flex-col">
      {isNotSaved && (
        <Banner tone="danger" variant="bar">
          {text(
            "「示範詩歌一」離線不可用。",
            "“示範詩歌一” is not available offline.",
          )}
        </Banner>
      )}
      <div className="min-h-0 flex-1">
        <ServiceChrome
          titleAlign="start"
          eyebrow={text("服事模式 · 五線譜", "Service mode · Staff")}
          title="示範詩歌一"
          start={
            <Button
              variant="icon-square"
              aria-label={text("離開服事模式", "Leave service mode")}
            >
              <Icon icon={X} />
            </Button>
          }
          end={<Controls />}
          footer={
            state ? undefined : <Pages index={index} onIndexChange={setIndex} />
          }
        >
          {state ? (
            <div className="flex size-full items-center justify-center p-6">
              {state}
            </div>
          ) : (
            <SwipePager
              aria-label={text("樂譜的頁", "Pages")}
              hasMarkers={false}
              items={pages}
              index={index}
              onIndexChange={setIndex}
              pageLabel={pageOf}
            >
              {({ id }: Readonly<{ id: string }>) => (
                <Sheet page={Number(id)} />
              )}
            </SwipePager>
          )}
        </ServiceChrome>
      </div>
    </div>
  );
}

const meta = {
  title: "Pages/VersionService",
  component: Service,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Service>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** The device could not keep the work, so service mode needs a connection. */
export const NotSaved: Story = { args: { isNotSaved: true } };
export const Empty: Story = {
  args: {
    state: (
      <StateView
        state="empty"
        variant="page"
        title={text("還沒有樂譜檔。", "No score files yet.")}
      />
    ),
  },
};
export const Loading: Story = {
  args: {
    state: (
      <StateView
        state="loading"
        variant="page"
        title={text("正在載入版本…", "Loading the version…")}
      />
    ),
  },
};
export const Failed: Story = {
  args: {
    state: (
      <StateView
        state="error"
        variant="page"
        title={text("伺服器發生錯誤。", "The server had an error.")}
        action={
          <Button variant="secondary">{text("再試一次", "Try again")}</Button>
        }
      />
    ),
  },
};
