import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

test("renders the music work list in the browser's language", async () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ items: [], next_cursor: null }), {
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );
  document.body.innerHTML = '<div id="root"></div>';

  await import("./main");

  expect(
    await screen.findByRole("heading", { level: 1, name: "Music works" }),
  ).toBeDefined();
  expect(await screen.findByText("No music works yet.")).toBeDefined();
});
