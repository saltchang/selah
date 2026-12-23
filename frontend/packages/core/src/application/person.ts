import type {
  Credit,
  CreditRole,
  CreditTarget,
  Person,
  PersonCredit,
  PersonFields,
  PersonSummary,
} from "../domain/person";
import type { Page } from "./library";
import type { Result } from "./result";

export interface PersonGateway {
  /** At most 20 people whose name has the text. The people whose whole name is the text come first. */
  readonly find: (text: string) => Promise<Result<readonly PersonSummary[]>>;
  /** Fails with `notFound` when no person has the ID. */
  readonly get: (id: string) => Promise<Result<Person>>;
  /** A request again with the same key returns the person of the first request. */
  readonly create: (
    name: string,
    idempotencyKey: string,
  ) => Promise<Result<Person>>;
  /** Fails with `conflict` when `revision` is not the person's current revision. */
  readonly update: (
    person: Readonly<Pick<Person, "id" | "revision">>,
    change: Readonly<Partial<PersonFields>>,
  ) => Promise<Result<Person>>;
  /** The works and versions that credit the person. The credits of one role are next to each other. */
  readonly creditsOf: (
    id: string,
    cursor: string | null,
  ) => Promise<Result<Page<PersonCredit>>>;
  /** Fails with `notFound` when no target has the ID, or when the server is older than credits. */
  readonly credits: (
    target: CreditTarget,
  ) => Promise<Result<readonly Credit[]>>;
  /** Changes nothing when the target already credits the person in the role. */
  readonly addCredit: (
    target: CreditTarget,
    role: CreditRole,
    personId: string,
  ) => Promise<Result<null>>;
  /** Changes nothing when the target does not credit the person in the role. */
  readonly removeCredit: (
    target: CreditTarget,
    role: CreditRole,
    personId: string,
  ) => Promise<Result<null>>;
}

/** A person that an editor names in a credit and that selah does not have yet. */
export interface NewPerson extends PersonFields {
  /** Stays the same when the editor tries again, so a retry creates no second person. */
  readonly idempotencyKey: string;
}

/** Credits a person. It creates a new person first. */
export const creditPerson =
  ({ create, addCredit }: Pick<PersonGateway, "create" | "addCredit">) =>
  async (
    target: CreditTarget,
    role: CreditRole,
    person: PersonSummary | NewPerson,
  ): Promise<Result<null>> => {
    if ("id" in person) return addCredit(target, role, person.id);
    const created = await create(person.name, person.idempotencyKey);
    return created.ok ? addCredit(target, role, created.value.id) : created;
  };
