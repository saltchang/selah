import { expect, test } from "vitest";
import { appLinkFor } from "./appSignIn";

test("puts the App authorization code and the state into the App's deep link", async () => {
  const challenges: string[] = [];
  const link = appLinkFor((codeChallenge) => {
    challenges.push(codeChallenge);
    return Promise.resolve({ ok: true, value: "c1" });
  });

  expect(await link({ codeChallenge: "abc", state: "s 1&x" })).toEqual({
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
    await appLinkFor(() => Promise.resolve(refused))({
      codeChallenge: "abc",
      state: "s1",
    }),
  ).toEqual(refused);
});
