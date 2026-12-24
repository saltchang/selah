import { expect, test, vi } from "vitest";
import { reauthenticationPrompt } from "./reauthentication";

test("operations that ask at the same time share one question and its answer", async () => {
  const prompt = reauthenticationPrompt();
  const answers = Promise.all([prompt.ask(), prompt.ask()]);
  expect(prompt.isOpen()).toBe(true);
  prompt.settle(true);
  expect(prompt.isOpen()).toBe(false);
  expect(await answers).toEqual([true, true]);
});

test("a question after a cancelled one waits for its own answer", async () => {
  const prompt = reauthenticationPrompt();
  const first = prompt.ask();
  prompt.settle(false);
  expect(await first).toBe(false);
  const second = prompt.ask();
  expect(prompt.isOpen()).toBe(true);
  prompt.settle(true);
  expect(await second).toBe(true);
});

test("a subscriber hears when the question opens and closes until it leaves", () => {
  const prompt = reauthenticationPrompt();
  const listener = vi.fn();
  const leave = prompt.subscribe(listener);
  void prompt.ask();
  prompt.settle(false);
  expect(listener).toHaveBeenCalledTimes(2);
  leave();
  void prompt.ask();
  expect(listener).toHaveBeenCalledTimes(2);
});
