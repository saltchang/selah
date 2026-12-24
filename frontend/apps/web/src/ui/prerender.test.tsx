import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, test } from "vitest";
import type { SignInPage } from "./signInPage";
import { hydrate } from "./hydrate";
import { renderSignInPage } from "./prerender";
import { webApp } from "./App";
import { refusedPasskeys } from "./testPasskeys";
import { noReauthentication } from "./testReauthentication";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";
import { noRecentVersions } from "./testRecentVersions";

const failing = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

const client = (offer: SignInPage) =>
  webApp({
    library: {
      list: failing,
      get: failing,
      search: failing,
      suggest: failing,
      searchFilters: failing,
      create: failing,
      update: failing,
      remove: failing,
      version: {
        get: failing,
        create: failing,
        update: failing,
        remove: failing,
      },
      recentVersions: noRecentVersions,
      links: noLinks,
      people: noPeople,
      role: failing,
      scoreFiles: {
        versions: failing,
        upload: failing,
        read: failing,
        download: failing,
      },
      offline: {
        save: failing,
        works: failing,
        versions: failing,
      },
    },
    totp: refusedTotp,
    passkeys: refusedPasskeys,
    reauthentication: noReauthentication,
    membership: refusedMembership,
    identity: {
      setPassword: failing,
      signIn: failing,
      finishSignIn: failing,
      signOut: failing,
      listSignInProviders: failing,
      signInMethods: failing,
      requestSignInLink: failing,
      signInWithLink: failing,
      signInWithPasskey: failing,
    },
    setupToken: null,
    signInLinkToken: null,
    authorizeApp: failing,
    offer,
  });

const everything: SignInPage = {
  locale: "en",
  signInLink: true,
  passkey: true,
  providers: ["google"],
};

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

test("prerenders the sign-in page with the methods the deployment offers", async () => {
  window.history.replaceState(null, "", "/");
  document.body.innerHTML = await renderSignInPage(everything);

  expect(
    screen.getByRole("heading", { level: 1, name: "Sign in" }),
  ).toBeDefined();
  expect(
    screen.getByRole("button", { name: "Email me a sign-in link" }),
  ).toBeDefined();
  expect(
    screen.getByRole("link", { name: "Sign in with Google" }),
  ).toBeDefined();
});

test("prerenders no sign-in link or Google sign-in that the deployment does not offer", async () => {
  window.history.replaceState(null, "", "/");
  document.body.innerHTML = await renderSignInPage({
    locale: "zh-Hant-TW",
    signInLink: false,
    passkey: false,
    providers: [],
  });

  expect(screen.getByRole("heading", { level: 1, name: "登入" })).toBeDefined();
  expect(screen.queryAllByRole("button", { name: /連結/u })).toEqual([]);
  expect(screen.queryAllByRole("link", { name: /Google/u })).toEqual([]);
});

test("the client takes over the prerendered page without rendering it anew, and keeps what the member typed before", async () => {
  window.history.replaceState(null, "", "/");
  const root = document.createElement("div");
  root.id = "root";
  root.innerHTML = await renderSignInPage(everything);
  document.body.append(root);
  const email = screen.getByRole<HTMLInputElement>("textbox", {
    name: /Email/u,
  });
  email.value = "a@example.com";
  const password = root.querySelector<HTMLInputElement>(
    'input[name="password"]',
  );
  if (password === null) throw new Error("no password field");
  password.value = "secret";
  const errors: unknown[] = [];

  const app = await client(everything);
  await act(async () => {
    hydrate(<StrictMode>{app}</StrictMode>, (error) => errors.push(error));
  });

  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: /Email/u })).toBe(email),
  );
  expect(errors).toEqual([]);
  expect(email.value).toBe("a@example.com");
  expect(password.value).toBe("secret");
});

test("the App sign-in page offers Google only after the client reads the App's request, without a mismatch", async () => {
  const root = document.createElement("div");
  root.id = "root";
  root.innerHTML = await renderSignInPage(everything, "/app-sign-in");
  document.body.append(root);
  expect(
    screen
      .getByRole("link", { name: "Sign in with Google" })
      .hasAttribute("href"),
  ).toBe(false);
  window.history.replaceState(
    null,
    "",
    "/app-sign-in#code_challenge=c1&state=s1",
  );
  const errors: unknown[] = [];

  const app = await client(everything);
  await act(async () => {
    hydrate(<StrictMode>{app}</StrictMode>, (error) => errors.push(error));
  });

  await waitFor(() =>
    expect(
      screen
        .getByRole("link", { name: "Sign in with Google" })
        .getAttribute("href"),
    ).toBe("/api/v1/sign-in/google?code_challenge=c1&state=s1"),
  );
  expect(errors).toEqual([]);
  expect(screen.queryByRole("button", { name: /Allow/u })).toBeNull();
});

test("the client shows the TOTP step of a sign-in with Google after it takes the prerendered page over", async () => {
  const root = document.createElement("div");
  root.id = "root";
  root.innerHTML = await renderSignInPage(everything);
  document.body.append(root);
  window.history.replaceState(null, "", "/#totp");
  const errors: unknown[] = [];

  const app = await client(everything);
  await act(async () => {
    hydrate(<StrictMode>{app}</StrictMode>, (error) => errors.push(error));
  });

  await screen.findByRole("heading", { level: 1, name: "Enter your code" });
  expect(errors).toEqual([]);
});
