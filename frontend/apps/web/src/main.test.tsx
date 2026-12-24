import { screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

test("renders the home page in the browser's language", async () => {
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
    // The first import of the home page can take longer than the 1 second that findBy waits.
    await screen.findByRole(
      "heading",
      { level: 1, name: "Home" },
      { timeout: 10_000 },
    ),
  ).toBeDefined();
  expect(
    await screen.findByText("You have not opened a version yet"),
  ).toBeDefined();
}, 15_000);
