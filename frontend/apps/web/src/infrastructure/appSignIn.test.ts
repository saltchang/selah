import { expect, test, vi } from "vitest";
import { appLinkFor } from "./appSignIn";

const unused = () => Promise.reject(new Error("unused"));

test("puts the App authorization code and the state into the App's deep link", async () => {
  const challenges: string[] = [];
  const link = appLinkFor((codeChallenge) => {
    challenges.push(codeChallenge);
    return Promise.resolve({ ok: true, value: "c1" });
  }, unused);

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
    await appLinkFor(
      () => Promise.resolve(refused),
      unused,
    )({
      codeChallenge: "abc",
      state: "s1",
    }),
  ).toEqual(refused);
});

test("verifies the member before it authorizes an App that asks for it", async () => {
  const steps: string[] = [];
  const link = appLinkFor(
    () => {
      steps.push("authorize");
      return Promise.resolve({ ok: true, value: "c1" });
    },
    () => {
      steps.push("verify");
      return Promise.resolve({ ok: true, value: null });
    },
  );

  await link({ codeChallenge: "abc", state: "s1", reauthenticate: true });

  expect(steps).toEqual(["verify", "authorize"]);
});

test("does not authorize the App when the member does not verify", async () => {
  const authorize = vi.fn(unused);
  const refused = {
    ok: false as const,
    error: { kind: "reauthenticationRequired" as const },
  };

  expect(
    await appLinkFor(authorize, () => Promise.resolve(refused))({
      codeChallenge: "abc",
      state: "s1",
      reauthenticate: true,
    }),
  ).toEqual(refused);
  expect(authorize).not.toHaveBeenCalled();
});
