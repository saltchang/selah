import type { Fetch } from "@selah/api-client";
import { expect, test, vi } from "vitest";
import { recentVersionGateway } from "./recentVersion";

const gatewayOn = (status: number, body?: unknown) => {
  const fetch = vi.fn<Fetch>(() =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
  const gateway = recentVersionGateway("http://selah.test", fetch);
  return { gateway, sent: () => fetch.mock.calls[0]?.[0] };
};

test("reads the versions that the member opened", async () => {
  const { gateway } = gatewayOn(200, {
    items: [
      {
        id: "v1",
        catalog_number: 7,
        kind: "arrangement",
        language: "zh-Hant",
        key: "Bb",
        music_work: { id: "w1", title: "Grace" },
      },
    ],
  });

  expect(await gateway.list()).toEqual({
    ok: true,
    value: [
      {
        work: { id: "w1", title: "Grace" },
        version: {
          id: "v1",
          catalogNumber: 7,
          kind: "arrangement",
          language: "zh-Hant",
          key: "Bb",
        },
      },
    ],
  });
});

test("records a version by its ID", async () => {
  const { gateway, sent } = gatewayOn(204);

  expect(await gateway.record("v1")).toEqual({ ok: true, value: null });
  expect([sent()?.method, sent()?.url]).toEqual([
    "PUT",
    "http://selah.test/api/v1/recent-versions/v1",
  ]);
});
