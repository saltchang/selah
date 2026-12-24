import { act, screen } from "@testing-library/react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
// Their first import can take seconds, which here do not count towards the time limit of the test.
import "web/ui/Home";
import "./ui/App";

const commands: Record<string, unknown> = {
  server: "https://selah.example.org/",
  signed_in: true,
  api_request: (() => {
    const head = new TextEncoder().encode(
      JSON.stringify({
        status: 200,
        headers: [["content-type", "application/json"]],
      }),
    );
    const body = new TextEncoder().encode('{"items":[],"next_cursor":null}');
    const framed = new Uint8Array(4 + head.length + body.length);
    new DataView(framed.buffer).setUint32(0, head.length);
    framed.set(head, 4);
    framed.set(body, 4 + head.length);
    return framed.buffer;
  })(),
};

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string) => Promise.resolve(commands[command]),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => undefined),
}));

vi.mock("react-dom/client", async (importOriginal) => {
  const client = await importOriginal<typeof import("react-dom/client")>();
  return { ...client, createRoot: vi.fn(client.createRoot) };
});

test("shows the home page of a member who signed in before, in the system's language", async () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
  document.body.innerHTML = '<div id="root"></div>';

  await import("./main");

  expect(
    await screen.findByRole("heading", { level: 1, name: "Home" }),
  ).toBeDefined();
  expect(
    await screen.findByText("You have not opened a version yet"),
  ).toBeDefined();

  // Otherwise React can still render after Vitest removed the window, which fails the run.
  act(() => {
    vi.mocked(createRoot).mock.results[0]?.value.unmount();
  });
  expect(document.body.textContent).toBe("");
});
