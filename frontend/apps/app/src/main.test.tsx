import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

const commands: Record<string, unknown> = {
  server: "https://selah.example.org/",
  signed_in: true,
  api_request: {
    status: 200,
    headers: [["content-type", "application/json"]],
    body: Array.from(
      new TextEncoder().encode('{"items":[],"next_cursor":null}'),
    ),
  },
};

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string) => Promise.resolve(commands[command]),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => undefined),
}));

test("shows the music works of a member who signed in before, in the system's language", async () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
  document.body.innerHTML = '<div id="root"></div>';

  await import("./main");

  expect(
    await screen.findByRole("heading", { level: 1, name: "Music works" }),
  ).toBeDefined();
  expect(await screen.findByText("No music works yet.")).toBeDefined();
});
