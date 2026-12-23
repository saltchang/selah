import { expect, test } from "vitest";
import {
  invitationTokenOf,
  setupTokenOf,
  signInLinkTokenOf,
} from "./setupLink";

test("reads the token from the fragment of a setup link", () => {
  expect(
    setupTokenOf({ pathname: "/setup-password", hash: "#token=abc123" }),
  ).toBe("abc123");
});

test("reads the token from the fragment of a sign-in link", () => {
  expect(
    signInLinkTokenOf({ pathname: "/sign-in-link", hash: "#token=abc123" }),
  ).toBe("abc123");
  expect(
    signInLinkTokenOf({ pathname: "/setup-password", hash: "#token=abc123" }),
  ).toBeNull();
});

test("reads the token from the fragment of an invitation link", () => {
  expect(
    invitationTokenOf({ pathname: "/invitation", hash: "#token=abc123" }),
  ).toBe("abc123");
});

test.each([
  { pathname: "/", hash: "#token=abc123" },
  { pathname: "/setup-password", hash: "" },
])(
  "finds no token in $pathname$hash",
  (location: Readonly<{ pathname: string; hash: string }>) => {
    expect(setupTokenOf(location)).toBeNull();
  },
);
