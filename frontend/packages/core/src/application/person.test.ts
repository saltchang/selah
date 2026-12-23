import { expect, test, vi } from "vitest";
import type { CreditTarget } from "../domain/person";
import { creditPerson } from "./person";

const target: CreditTarget = { kind: "musicWork", id: "w1" };
const credited = () => Promise.resolve({ ok: true as const, value: null });

test("credits a person that selah has, without creating one", async () => {
  const create = vi.fn();
  const addCredit = vi.fn(credited);

  const result = await creditPerson({ create, addCredit })(target, "composer", {
    id: "p1",
    name: "Author",
  });

  expect(result.ok).toBe(true);
  expect(create).not.toHaveBeenCalled();
  expect(addCredit).toHaveBeenCalledWith(target, "composer", "p1");
});

test("creates a new person before it credits the person", async () => {
  const create = vi.fn((name: string) =>
    Promise.resolve({
      ok: true as const,
      value: { id: "p2", name, revision: 1 },
    }),
  );
  const addCredit = vi.fn(credited);

  await creditPerson({ create, addCredit })(target, "lyricist", {
    name: "New author",
    idempotencyKey: "k1",
  });

  expect(create).toHaveBeenCalledWith("New author", "k1");
  expect(addCredit).toHaveBeenCalledWith(target, "lyricist", "p2");
});

test("credits nobody when it cannot create the person", async () => {
  const failure = { ok: false as const, error: { kind: "forbidden" as const } };
  const addCredit = vi.fn(credited);

  const result = await creditPerson({
    create: () => Promise.resolve(failure),
    addCredit,
  })(target, "lyricist", { name: "New author", idempotencyKey: "k1" });

  expect(result).toEqual(failure);
  expect(addCredit).not.toHaveBeenCalled();
});
