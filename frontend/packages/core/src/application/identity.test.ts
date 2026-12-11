import { expect, test } from "vitest";
import type { IdentityGateway } from "./identity";
import { authorizeApp, setPassword, signIn, signOut } from "./identity";
import type { Result } from "./result";

const refused: Result<null> = {
  ok: false,
  error: { kind: "unauthenticated", requestId: "r1" },
};

const recording = (result: Result<null>) => {
  const calls: unknown[][] = [];
  const answer =
    (name: string) =>
    (...args: readonly string[]) => {
      calls.push([name, ...args]);
      return Promise.resolve(result);
    };
  const gateway: IdentityGateway = {
    setPassword: answer("setPassword"),
    signIn: answer("signIn"),
    signOut: answer("signOut"),
    authorizeApp: (...args: readonly string[]) => {
      calls.push(["authorizeApp", ...args]);
      return Promise.resolve(
        result.ok ? { ok: true as const, value: "c1" } : result,
      );
    },
  };
  return { calls, gateway };
};

test("sets the password of a setup link through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  const result = await setPassword(gateway)("t1", "correct horse battery");

  expect(result).toEqual({ ok: true, value: null });
  expect(calls).toEqual([["setPassword", "t1", "correct horse battery"]]);
});

test("signs in through the gateway and returns its error", async () => {
  const { calls, gateway } = recording(refused);

  const result = await signIn(gateway)("a@selah.test", "wrong password!");

  expect(result).toEqual(refused);
  expect(calls).toEqual([["signIn", "a@selah.test", "wrong password!"]]);
});

test("signs out through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await signOut(gateway)()).toEqual({ ok: true, value: null });
  expect(calls).toEqual([["signOut"]]);
});

test("authorizes the App with the code challenge through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await authorizeApp(gateway)("x".repeat(43))).toEqual({
    ok: true,
    value: "c1",
  });
  expect(calls).toEqual([["authorizeApp", "x".repeat(43)]]);
});
