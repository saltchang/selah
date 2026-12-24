import { afterEach, expect, test, vi } from "vitest";
import { browserDownload } from "./download";

afterEach(() => vi.restoreAllMocks());

test("lets the browser download the score file under the name", async () => {
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);

  const result = await browserDownload("https://selah.test")(
    "f1",
    "101 Grace staff.pdf",
  );

  expect(result).toEqual({ ok: true, value: null });
  const [link] = click.mock.contexts as HTMLAnchorElement[];
  expect(link?.href).toBe("https://selah.test/api/v1/score-files/f1/content");
  expect(link?.download).toBe("101 Grace staff.pdf");
});
