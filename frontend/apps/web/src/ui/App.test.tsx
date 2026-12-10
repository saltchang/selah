import type { MusicWorkSummary } from "@selah/core/domain/library";
import { activate } from "@selah/i18n";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { App } from "./App";
import type { ListMusicWorks } from "./MusicWorkList";

const work = (n: number): MusicWorkSummary => ({
  id: `w${n}`,
  title: `Work ${n}`,
  versionCount: n,
});

const pages: Record<string, Awaited<ReturnType<ListMusicWorks>>> = {
  first: { ok: true, value: { items: [work(1), work(2)], nextCursor: "w2" } },
  w2: { ok: true, value: { items: [work(3)], nextCursor: null } },
};

const listing =
  (byCursor: Readonly<typeof pages>): ListMusicWorks =>
  (cursor) =>
    Promise.resolve(
      byCursor[cursor ?? "first"] ?? {
        ok: false,
        error: { kind: "unexpected" },
      },
    );

beforeEach(() => activate("zh-Hant-TW"));
afterEach(cleanup);

test("shows the first page and loads the next page", async () => {
  render(<App listMusicWorks={listing(pages)} />);

  expect(await screen.findByText("Work 2 · 2 個版本")).toBeDefined();
  expect(screen.queryByText(/Work 3/)).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "載入更多" }));

  expect(await screen.findByText("Work 3 · 3 個版本")).toBeDefined();
  expect(screen.queryByRole("button", { name: "載入更多" })).toBeNull();
});

test("switches the page to English without reloading", async () => {
  render(<App listMusicWorks={listing(pages)} />);
  expect(screen.getByRole("heading", { level: 1, name: "作品" })).toBeDefined();

  fireEvent.change(screen.getByRole("combobox", { name: "語言" }), {
    target: { value: "en" },
  });

  expect(
    await screen.findByRole("heading", { level: 1, name: "Music works" }),
  ).toBeDefined();
  expect(await screen.findByText("Work 1 · 1 version")).toBeDefined();
  expect(document.documentElement.lang).toBe("en");
});

test("says when there are no music works", async () => {
  render(
    <App
      listMusicWorks={listing({
        first: { ok: true, value: { items: [], nextCursor: null } },
      })}
    />,
  );

  expect(await screen.findByText("還沒有作品。")).toBeDefined();
});

test("shows a translated error and retries the first page", async () => {
  const results: Awaited<ReturnType<ListMusicWorks>>[] = [
    { ok: false, error: { kind: "unavailable", requestId: "r1" } },
    pages["first"]!,
  ];
  render(<App listMusicWorks={() => Promise.resolve(results.shift()!)} />);

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
  fireEvent.click(screen.getByRole("button", { name: "再試一次" }));

  expect(await screen.findByText("Work 1 · 1 個版本")).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
});
