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

const kindsOfType: Readonly<Record<string, AppErrorKind>> = {
  [sessionRevoked]: "sessionRevoked",
  "/problems/last-mfa": "lastMfa",
  "/problems/mfa-required": "mfaRequired",
  "/problems/passkey-required": "passkeyRequired",
};

const isRevoked = (problem: unknown): boolean =>
  typeof problem === "object" &&
  problem !== null &&
  "type" in problem &&
  problem.type === sessionRevoked;

type ProblemBody = Readonly<{
  type?: string;
  request_id?: string;
  errors?: readonly Readonly<{ code: string }>[];
}>;

const kindOfProblem = (
  status: number,
  problem: ProblemBody | undefined,
): AppErrorKind => {
  const kind = kindsOfType[problem?.type ?? ""];
  if (kind !== undefined) return kind;
  // Only the catalog number of a version has the code `taken`.
  return problem?.errors?.some(({ code }) => code === "taken") === true
    ? "catalogNumberTaken"
    : kindOf(status);
};

export const failure = (
  status: number,
  problem: ProblemBody | undefined,
): Result<never> => ({
  ok: false,
  error: {
    kind: kindOfProblem(status, problem),
    requestId: problem?.request_id,
  },
});

export const unreachable: Result<never> = {
  ok: false,
  error: { kind: "unavailable" },
};

type Answer<Data> = Readonly<{
  data?: Data;
  error?: ProblemBody;
  response: Response;
}>;

/** The value that `toValue` takes from a successful response, or the error of the response or of the connection. */
export const answered = async <Data, Value>(
  request: Readonly<Promise<Answer<Data>>>,
  toValue: (data: Data, status: number) => Value | Promise<Value>,
): Promise<Result<Value>> => {
  try {
    const { data, error, response } = await request;
    return response.ok
      ? { ok: true, value: await toValue(data as Data, response.status) }
      : failure(response.status, error);
  } catch {
    return unreachable;
  }
};

/** The result of a request whose response has no body. */
export const done = (
  request: Readonly<Promise<Answer<unknown>>>,
): Promise<Result<null>> => answered(request, () => null);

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
