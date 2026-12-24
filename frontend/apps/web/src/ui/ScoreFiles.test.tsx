import type { AppErrorKind } from "@selah/core/application/result";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import type { Version } from "@selah/core/domain/version";
import { activate } from "@selah/i18n";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { webApp } from "./App";
import type { ScoreFileActions } from "./ScoreFiles";
import { refusedPasskeys } from "./testPasskeys";
import { noReauthentication } from "./testReauthentication";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";

const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

const pdf = {
  id: "f1",
  scoreType: "staff",
  format: "pdf",
  size: 1867,
} as const;
const version = (scoreFiles: Version["scoreFiles"]): Version => ({
  ...undescribedVersion,
  id: "v1",
  catalogNumber: 7,
  scoreFiles,
});
const listed =
  (versions: readonly Version[]): ScoreFileActions["versions"] =>
  () =>
    Promise.resolve({ ok: true, value: versions });

const drawsPages: ScoreFileActions["read"] = (_id, label) => {
  const page = document.createElement("canvas");
  page.setAttribute("role", "img");
  page.setAttribute("aria-label", label(1));
  return Promise.resolve({ ok: true, value: [page] });
};

const show = async (scoreFiles: Partial<ScoreFileActions>) =>
  render(
    await webApp({
      library: {
        list: () =>
          Promise.resolve({
            ok: true,
            value: {
              items: [
                { id: "w1", title: "Grace", versionCount: 1, revision: 1 },
              ],
              nextCursor: null,
            },
          }),
        get: failing("unexpected"),
        search: failing("unexpected"),
        suggest: failing("unexpected"),
        searchFilters: failing("unexpected"),
        create: failing("unexpected"),
        update: failing("unexpected"),
        remove: failing("unexpected"),
        version: {
          get: failing("unexpected"),
          create: failing("unexpected"),
          update: failing("unexpected"),
          remove: failing("unexpected"),
        },
        links: noLinks,
        people: noPeople,
        role: () => Promise.resolve({ ok: true, value: "viewer" }),
        scoreFiles: {
          versions: listed([version([pdf])]),
          upload: failing("unexpected"),
          read: drawsPages,
          ...scoreFiles,
        },
        offline: {
          save: failing("unexpected"),
          works: () => Promise.resolve({ ok: true, value: [] }),
          scoreFiles: {
            versions: failing("unexpected"),
            upload: null,
            read: failing("unexpected"),
          },
        },
      },
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      reauthentication: noReauthentication,
      membership: refusedMembership,
      identity: {
        setPassword: failing("unexpected"),
        signIn: failing("unexpected"),
        finishSignIn: failing("unexpected"),
        signOut: failing("unexpected"),
        signInMethods: failing("unexpected"),
        requestSignInLink: failing("unexpected"),
        signInWithLink: failing("unexpected"),
        signInWithPasskey: failing("unexpected"),
        listSignInProviders: failing("unexpected"),
      },
      setupToken: null,
      signInLinkToken: null,
      authorizeApp: failing("unexpected"),
      offer: null,
    }),
  );

const openScores = async () =>
  fireEvent.click(
    await screen.findByRole("button", { name: "「Grace」的樂譜" }),
  );

const scoreTypeNames: Record<string, string> = {
  staff: "五線譜",
  lead: "主領譜",
};

const upload = async (name: string, bytes = "%PDF-1.7", type = "lead") => {
  const form = screen.getByRole("form", { name: "上傳 PDF 樂譜檔" });
  fireEvent.click(within(form).getByRole("button", { name: /譜種/ }));
  fireEvent.click(
    await screen.findByRole("option", { name: scoreTypeNames[type] }),
  );
  const file = form.querySelector<HTMLInputElement>('input[type="file"]');
  if (file === null) throw new Error("no file input");
  fireEvent.change(file, {
    target: { files: [new File([bytes], name, { type: "application/pdf" })] },
  });
  fireEvent.submit(form);
};

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() => import("./MusicWorkList"));
beforeEach(() => activate("zh-Hant-TW"));
afterEach(cleanup);

test("shows the pages of a PDF score file in the score reader", async () => {
  await show({});
  await openScores();

  expect(
    await screen.findByRole("heading", { level: 2, name: "編號 7" }),
  ).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "閱讀五線譜" }));

  const reader = await screen.findByRole("region", { name: "閱讀五線譜" });
  expect(
    await within(reader).findByRole("img", { name: "第 1 頁" }),
  ).toBeDefined();
});

test("says why the score reader could not show the score file", async () => {
  await show({ read: failing("unauthenticated") });
  await openScores();

  fireEvent.click(await screen.findByRole("button", { name: "閱讀五線譜" }));

  expect((await screen.findByRole("alert")).textContent).toBe("請先登入。");
});

test("lists no read button for a format the reader does not show", async () => {
  await show({
    versions: listed([version([{ ...pdf, format: "musicxml" }])]),
  });
  await openScores();

  expect(await screen.findByText("還沒有樂譜檔。")).toBeDefined();
  expect(screen.queryByRole("button", { name: /閱讀/ })).toBeNull();
});

test("uploads a PDF file and lists it with the version", async () => {
  const uploads: unknown[] = [];
  let versions = [version([])];
  await show({
    versions: () => Promise.resolve({ ok: true, value: versions }),
    upload: (versionId, scoreType) => {
      uploads.push([versionId, scoreType]);
      versions = [version([{ ...pdf, scoreType: "lead" }])];
      return Promise.resolve({
        ok: true,
        value: { ...pdf, scoreType: "lead" },
      });
    },
  });
  await openScores();
  await screen.findByText("還沒有樂譜檔。");

  await upload("score.pdf");

  expect((await screen.findByRole("status")).textContent).toBe(
    "已上傳主領譜。",
  );
  expect(
    await screen.findByRole("button", { name: "閱讀主領譜" }),
  ).toBeDefined();
  expect(uploads).toEqual([["v1", "lead"]]);
});

test.each<[AppErrorKind, string]>([
  ["invalid", "請選擇不超過 50 MB 的 PDF 檔。"],
  ["forbidden", "你的權限角色不能做這件事。"],
  ["unavailable", "無法連上 selah。請檢查網路連線後再試一次。"],
])("says why an upload failed with %s", async (kind, message) => {
  await show({ upload: failing(kind) });
  await openScores();
  await screen.findByRole("form", { name: "上傳 PDF 樂譜檔" });

  await upload("score.pdf");

  expect((await screen.findByRole("alert")).textContent).toBe(message);
});

test("asks for a file before it uploads an empty one", async () => {
  const uploads: unknown[] = [];
  await show({
    upload: (versionId) => {
      uploads.push(versionId);
      return failing("unexpected")();
    },
  });
  await openScores();
  await screen.findByRole("form", { name: "上傳 PDF 樂譜檔" });

  await upload("empty.pdf", "");

  expect((await screen.findByRole("alert")).textContent).toBe(
    "請選擇不超過 50 MB 的 PDF 檔。",
  );
  expect(uploads).toEqual([]);
});

test("says why the versions could not load", async () => {
  await show({ versions: failing("unavailable") });
  await openScores();

  expect((await screen.findByRole("alert")).textContent).toBe(
    "無法連上 selah。請檢查網路連線後再試一次。",
  );
});

test("hides the scores again", async () => {
  await show({});
  await openScores();
  await screen.findByRole("heading", { level: 2, name: "編號 7" });

  fireEvent.click(screen.getByRole("button", { name: "「Grace」的樂譜" }));

  expect(
    screen.queryByRole("heading", { level: 2, name: "編號 7" }),
  ).toBeNull();
});
