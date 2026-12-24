import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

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

test("shows the music works of a member who signed in before, in the system's language", async () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
  document.body.innerHTML = '<div id="root"></div>';

  // The first import of the lazy page can take longer than the 1 second that findBy waits.
  await import("web/ui/MusicWorkList");
  await import("./main");

  expect(
    await screen.findByRole("heading", { level: 1, name: "Music works" }),
  ).toBeDefined();
  expect(await screen.findByText("No music works yet.")).toBeDefined();
});
