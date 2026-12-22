import type { Fetch } from "@selah/api-client";
import type { AppErrorKind, Result } from "@selah/core/application/result";

const kinds: Partial<Record<number, AppErrorKind>> = {
  401: "unauthenticated",
  403: "forbidden",
  404: "notFound",
  409: "alreadyExists",
  412: "conflict",
  413: "invalid",
  422: "invalid",
  429: "rateLimited",
  503: "unavailable",
};

export const kindOf = (status: number): AppErrorKind =>
  kinds[status] ?? "unexpected";

const sessionRevoked = "/problems/session-revoked";

const isRevoked = (problem: unknown): boolean =>
  typeof problem === "object" &&
  problem !== null &&
  "type" in problem &&
  problem.type === sessionRevoked;

export const failure = (
  status: number,
  problem: Readonly<{ type?: string; request_id?: string }> | undefined,
): Result<never> => ({
  ok: false,
  error: {
    kind: isRevoked(problem) ? "sessionRevoked" : kindOf(status),
    requestId: problem?.request_id,
  },
});

export const unreachable: Result<never> = {
  ok: false,
  error: { kind: "unavailable" },
};

/**
 * Wraps `fetch` so that the device deletes its offline storage with `forget` before any caller sees a response that
 * says the server revoked the session (docs/architecture/architecture.md#同步 rule 5).
 */
export const forgettingRevokedSession =
  (fetch: Fetch, forget: () => Promise<unknown>): Fetch =>
  async (input: unknown) => {
    const response = await fetch(
      input instanceof Request ? input : new Request(String(input)),
    );
    if (response.status !== 401) return response;
    const problem: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    if (isRevoked(problem)) await forget();
    return response;
  };
