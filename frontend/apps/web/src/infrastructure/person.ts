import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type { PersonGateway } from "@selah/core/application/person";
import type {
  Credit,
  CreditRole,
  CreditTarget,
  PersonCredit,
  PersonSummary,
} from "@selah/core/domain/person";
import { answered, done } from "./problem";

export const toPersonSummary = ({
  id,
  name,
}: Readonly<Schemas["PersonItem"]>): PersonSummary => ({ id, name });

const toPerson = ({ id, name, revision }: Readonly<Schemas["Person"]>) => ({
  id,
  name,
  revision,
});

const toCredit = ({
  role,
  person,
}: Readonly<{
  role: CreditRole;
  person: Readonly<Schemas["PersonItem"]>;
}>): Credit => ({ role, person: toPersonSummary(person) });

type PersonCreditItem = Readonly<{
  role: CreditRole;
  music_work: Readonly<Schemas["CreditedMusicWork"]>;
  version: Readonly<Schemas["CreditedVersion"]> | null;
}>;

const toPersonCredit = ({
  role,
  music_work,
  version,
}: PersonCreditItem): PersonCredit => ({
  role,
  work: { id: music_work.id, title: music_work.title },
  version: version && {
    id: version.id,
    catalogNumber: version.catalog_number,
    kind: version.kind,
    language: version.language,
  },
});

type List<Item> = Readonly<{ items: readonly Item[] }>;

const paths = {
  musicWork: "/api/v1/music-works/{id}/credits",
  version: "/api/v1/versions/{id}/credits",
} as const;

const at = (id: string) => ({ path: { id } });

const creditActions = (
  client: Readonly<ReturnType<typeof createApiClient>>,
): Pick<PersonGateway, "credits" | "addCredit" | "removeCredit"> => {
  const credited = <Role extends CreditRole>(
    { id }: CreditTarget,
    role: CreditRole,
    personId: string,
    // The server refuses a role that the target does not have.
  ) => ({ params: { path: { id, role: role as Role, person_id: personId } } });
  return {
    credits: ({ kind, id }) =>
      answered(
        client.GET(paths[kind], { params: at(id) }),
        ({ items }: List<Parameters<typeof toCredit>[0]>) =>
          items.map(toCredit),
      ),
    addCredit: (target, role, personId) =>
      done(
        target.kind === "musicWork"
          ? client.PUT(
              `${paths.musicWork}/{role}/{person_id}`,
              credited<Schemas["MusicWorkCreditRole"]>(target, role, personId),
            )
          : client.PUT(
              `${paths.version}/{role}/{person_id}`,
              credited<Schemas["VersionCreditRole"]>(target, role, personId),
            ),
      ),
    removeCredit: (target, role, personId) =>
      done(
        target.kind === "musicWork"
          ? client.DELETE(
              `${paths.musicWork}/{role}/{person_id}`,
              credited<Schemas["MusicWorkCreditRole"]>(target, role, personId),
            )
          : client.DELETE(
              `${paths.version}/{role}/{person_id}`,
              credited<Schemas["VersionCreditRole"]>(target, role, personId),
            ),
      ),
  };
};

export const personGateway = (
  baseUrl: string,
  fetch?: Fetch,
): PersonGateway => {
  const client = createApiClient(baseUrl, fetch);
  return {
    ...creditActions(client),
    find: (text) =>
      answered(
        client.GET("/api/v1/people", { params: { query: { q: text } } }),
        ({ items }: List<Readonly<Schemas["PersonItem"]>>) =>
          items.map(toPersonSummary),
      ),
    get: (id) =>
      answered(client.GET("/api/v1/people/{id}", { params: at(id) }), toPerson),
    create: (name, idempotencyKey) =>
      answered(
        client.POST("/api/v1/people", {
          params: { header: { "Idempotency-Key": idempotencyKey } },
          body: { name },
        }),
        toPerson,
      ),
    update: ({ id, revision }, change) =>
      answered(
        client.PATCH("/api/v1/people/{id}", {
          params: { ...at(id), header: { "If-Match": `"${revision}"` } },
          headers: { "Content-Type": "application/merge-patch+json" },
          body: change,
        }),
        toPerson,
      ),
    creditsOf: (id, cursor) =>
      answered(
        client.GET("/api/v1/people/{id}/credits", {
          params: { ...at(id), query: cursor === null ? {} : { cursor } },
        }),
        (
          page: List<PersonCreditItem> &
            Readonly<{ next_cursor: string | null }>,
        ) => ({
          items: page.items.map(toPersonCredit),
          nextCursor: page.next_cursor,
        }),
      ),
  };
};
