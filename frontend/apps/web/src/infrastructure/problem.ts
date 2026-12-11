import type { AppErrorKind, Result } from "@selah/core/application/result";

const kinds: Partial<Record<number, AppErrorKind>> = {
  401: "unauthenticated",
  403: "forbidden",
  404: "notFound",
  412: "conflict",
  422: "invalid",
  429: "rateLimited",
  503: "unavailable",
};

export const failure = (
  status: number,
  problem: Readonly<{ request_id?: string }> | undefined,
): Result<never> => ({
  ok: false,
  error: {
    kind: kinds[status] ?? "unexpected",
    requestId: problem?.request_id,
  },
});

export const unreachable: Result<never> = {
  ok: false,
  error: { kind: "unavailable" },
};
