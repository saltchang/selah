import { expect, test } from "vitest";
import { setupTokenOf, signInFailedAt, signInLinkTokenOf } from "./setupLink";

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

test.each([
  { pathname: "/", hash: "#token=abc123" },
  { pathname: "/setup-password", hash: "" },
])(
  "finds no token in $pathname$hash",
  (location: Readonly<{ pathname: string; hash: string }>) => {
    expect(setupTokenOf(location)).toBeNull();
  },
);

test("knows the page that a failed sign-in at a provider returns to", () => {
  expect(signInFailedAt({ pathname: "/sign-in-failed" })).toBe(true);
  expect(signInFailedAt({ pathname: "/" })).toBe(false);
});
