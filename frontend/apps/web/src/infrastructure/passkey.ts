import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type { Passkey, PasskeyGateway } from "@selah/core/application/passkey";
import type { Result } from "@selah/core/application/result";
import { answered, done } from "./problem";
import { createPasskey, type WebauthnOptions } from "./webauthn";

const toPasskey = ({
  id,
  name,
  created_at,
  last_used_at,
}: Readonly<Schemas["Passkey"]>): Passkey => ({
  id,
  name,
  createdAt: created_at,
  lastUsedAt: last_used_at,
});

// The API answers `invalid` to both the name and the device's answer, but the member can only correct the name.
const refusedAnswer = (result: Result<null>): Result<null> =>
  !result.ok && result.error.kind === "invalid"
    ? { ok: false, error: { ...result.error, kind: "unexpected" } }
    : result;

export const passkeyGateway = (
  baseUrl: string,
  fetch?: Fetch,
): PasskeyGateway => {
  const client = createApiClient(baseUrl, fetch);
  return {
    list: () =>
      answered(
        client.GET("/api/v1/passkeys"),
        ({
          items,
        }: {
          readonly items: readonly Readonly<Schemas["Passkey"]>[];
        }) => items.map(toPasskey),
      ),
    register: async (name) => {
      const started = await answered(
        client.POST("/api/v1/passkeys/registration", { body: { name } }),
        ({ options }: WebauthnOptions) => options,
      );
      if (!started.ok) return started;
      const created = await createPasskey(started.value);
      if (!created.ok) return created;
      return refusedAnswer(
        await done(
          client.POST("/api/v1/passkeys", {
            body: { credential: created.value },
          }),
        ),
      );
    },
    remove: (id) =>
      done(
        client.DELETE("/api/v1/passkeys/{id}", { params: { path: { id } } }),
      ),
  };
};
