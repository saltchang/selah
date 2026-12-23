import { expect, test } from "vitest";
import { canChangeMusicWorks } from "../domain/role";
import type { IdentityGateway } from "./identity";
import {
  authorizeApp,
  finishSignIn,
  currentRole,
  listSignInProviders,
  requestSignInLink,
  setPassword,
  signIn,
  signInMethods,
  signInWithLink,
  signInWithPasskey,
  signOut,
} from "./identity";
import type { Result } from "./result";

const refused: Result<null> = {
  ok: false,
  error: { kind: "unauthenticated", requestId: "r1" },
};

const recording = (result: Result<null>) => {
  const calls: unknown[][] = [];
  const answer =
    (name: string) =>
    (...args: readonly unknown[]) => {
      calls.push([name, ...args]);
      return Promise.resolve(result);
    };
  const gateway: IdentityGateway = {
    setPassword: answer("setPassword"),
    signIn: (...args: readonly string[]) => {
      calls.push(["signIn", ...args]);
      return Promise.resolve(
        result.ok ? { ok: true as const, value: "needsCode" as const } : result,
      );
    },
    finishSignIn: (code) => {
      calls.push(["finishSignIn", code]);
      return Promise.resolve({ ok: true, value: 9 });
    },
    signOut: answer("signOut"),
    authorizeApp: (...args: readonly string[]) => {
      calls.push(["authorizeApp", ...args]);
      return Promise.resolve(
        result.ok ? { ok: true as const, value: "c1" } : result,
      );
    },
    signInProviders: () => {
      calls.push(["signInProviders"]);
      return Promise.resolve({ ok: true, value: ["google"] as const });
    },
    signInMethods: () => {
      calls.push(["signInMethods"]);
      return Promise.resolve({
        ok: true,
        value: { signInLink: true, passkey: true },
      });
    },
    currentRole: () => {
      calls.push(["currentRole"]);
      return Promise.resolve({ ok: true, value: "editor" });
    },
    requestSignInLink: answer("requestSignInLink"),
    signInWithLink: (token) => {
      calls.push(["signInWithLink", token]);
      return Promise.resolve({
        ok: true,
        value: { next: "signedIn", app: null },
      });
    },
    signInWithPasskey: answer("signInWithPasskey"),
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

const clearing = () => {
  const cleared: string[] = [];
  return {
    cleared,
    storage: {
      clear: () => {
        cleared.push("clear");
        return Promise.resolve({ ok: true as const, value: null });
      },
    },
  };
};

test("signs out through the gateway, then deletes the offline storage", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });
  const { cleared, storage } = clearing();

  expect(await signOut(gateway, storage)()).toEqual({ ok: true, value: null });
  expect(calls).toEqual([["signOut"]]);
  expect(cleared).toEqual(["clear"]);
});

test.each(["unauthenticated", "sessionRevoked"] as const)(
  "deletes the offline storage when the server had already ended the session (%s)",
  async (kind) => {
    const { gateway } = recording({ ok: false, error: { kind } });
    const { cleared, storage } = clearing();

    await signOut(gateway, storage)();

    expect(cleared).toEqual(["clear"]);
  },
);

test("keeps the offline storage when the sign-out does not reach the server", async () => {
  const unreachable = { ok: false, error: { kind: "unavailable" } } as const;
  const { gateway } = recording(unreachable);
  const { cleared, storage } = clearing();

  expect(await signOut(gateway, storage)()).toEqual(unreachable);
  expect(cleared).toEqual([]);
});

test("authorizes the App with the code challenge through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await authorizeApp(gateway)("x".repeat(43))).toEqual({
    ok: true,
    value: "c1",
  });
  expect(calls).toEqual([["authorizeApp", "x".repeat(43)]]);
});

test("lists the configured providers through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await listSignInProviders(gateway)()).toEqual({
    ok: true,
    value: ["google"],
  });
  expect(calls).toEqual([["signInProviders"]]);
});

test("reads the member's role through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await currentRole(gateway)()).toEqual({ ok: true, value: "editor" });
  expect(calls).toEqual([["currentRole"]]);
});

test.each([
  ["administrator", true],
  ["editor", true],
  ["contributor", false],
  ["viewer", false],
] as const)("says whether the role %s changes music works", (role, can) => {
  expect(canChangeMusicWorks(role)).toBe(can);
});

const app = { codeChallenge: "c".repeat(43), state: "s1" };

test("reads the sign-in methods, requests a link and signs in with it through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await signInMethods(gateway)()).toEqual({
    ok: true,
    value: { signInLink: true, passkey: true },
  });
  expect(await requestSignInLink(gateway)("a@selah.test", app)).toEqual({
    ok: true,
    value: null,
  });
  expect(await signInWithLink(gateway)("t1")).toEqual({
    ok: true,
    value: { next: "signedIn", app: null },
  });
  expect(calls).toEqual([
    ["signInMethods"],
    ["requestSignInLink", "a@selah.test", app],
    ["signInWithLink", "t1"],
  ]);
});

test("signs in with a passkey through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await signInWithPasskey(gateway)()).toEqual({ ok: true, value: null });
  expect(calls).toEqual([["signInWithPasskey"]]);
});

test("finishes a sign-in that needs a code through the gateway", async () => {
  const { calls, gateway } = recording({ ok: true, value: null });

  expect(await signIn(gateway)("a@selah.test", "correct horse")).toEqual({
    ok: true,
    value: "needsCode",
  });
  expect(await finishSignIn(gateway)("123456")).toEqual({ ok: true, value: 9 });
  expect(calls).toEqual([
    ["signIn", "a@selah.test", "correct horse"],
    ["finishSignIn", "123456"],
  ]);
});
