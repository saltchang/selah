import type { AppErrorKind, Result } from "@selah/core/application/result";

const kinds: Partial<Record<number, AppErrorKind>> = {
  401: "unauthenticated",
  403: "forbidden",
  404: "notFound",
  412: "conflict",
  413: "invalid",
  422: "invalid",
  429: "rateLimited",
  503: "unavailable",
};

export const kindOf = (status: number): AppErrorKind =>
  kinds[status] ?? "unexpected";

// The server ends a revoked session with its own problem type, so the client deletes its offline storage.
const sessionRevoked = "/problems/session-revoked";

export const failure = (
  status: number,
  problem: Readonly<{ type?: string; request_id?: string }> | undefined,
): Result<never> => ({
  ok: false,
  error: {
    kind: problem?.type === sessionRevoked ? "sessionRevoked" : kindOf(status),
    requestId: problem?.request_id,
  },
});

export const unreachable: Result<never> = {
  ok: false,
  error: { kind: "unavailable" },
};
