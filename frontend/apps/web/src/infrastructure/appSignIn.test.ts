import { expect, test } from "vitest";
import { appLinkFor, appSignInRequestOf } from "./appSignIn";

test("reads the code challenge and the state from the fragment of an App sign-in link", () => {
  expect(
    appSignInRequestOf({
      pathname: "/app-sign-in",
      hash: "#code_challenge=abc&state=s1",
    }),
  ).toEqual({ codeChallenge: "abc", state: "s1" });
});

test.each([
  { pathname: "/", hash: "#code_challenge=abc&state=s1" },
  { pathname: "/app-sign-in", hash: "#state=s1" },
  { pathname: "/app-sign-in", hash: "#code_challenge=abc" },
])(
  "finds no App sign-in request in $pathname$hash",
  (location: Readonly<{ pathname: string; hash: string }>) => {
    expect(appSignInRequestOf(location)).toBeNull();
  },
);

test("puts the App authorization code and the state into the App's deep link", async () => {
  const challenges: string[] = [];
  const link = appLinkFor(
    (codeChallenge) => {
      challenges.push(codeChallenge);
      return Promise.resolve({ ok: true, value: "c1" });
    },
    { codeChallenge: "abc", state: "s 1&x" },
  );

  expect(await link()).toEqual({
    ok: true,
    value: "selah://app-sign-in?code=c1&state=s+1%26x",
  });
  expect(challenges).toEqual(["abc"]);
});

test("returns the error of a refused App authorization", async () => {
  const refused = {
    ok: false as const,
    error: { kind: "unauthenticated" as const },
  };

  expect(
    await appLinkFor(() => Promise.resolve(refused), {
      codeChallenge: "abc",
      state: "s1",
    })(),
  ).toEqual(refused);
});
