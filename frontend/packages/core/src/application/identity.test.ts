import { expect, test } from "vitest";
import type { IdentityGateway } from "./identity";
import { listSignInProviders, setPassword, signIn, signOut } from "./identity";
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
    signInProviders: () => {
      calls.push(["signInProviders"]);
      return Promise.resolve({ ok: true, value: ["google"] as const });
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

test("lists the configured providers through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await listSignInProviders(gateway)()).toEqual({
    ok: true,
    value: ["google"],
  });
  expect(calls).toEqual([["signInProviders"]]);
});
