import { cleaned, isLine } from "./fields";
import type { MusicWorkSummary } from "./library";
import type { Version } from "./version";

export interface PersonFields {
  readonly name: string;
}

export interface PersonSummary extends PersonFields {
  readonly id: string;
}

export interface Person extends PersonSummary {
  readonly revision: number;
}

/** What a person did for a work or a version, in the order in which the client lists them. */
export const creditRoles = [
  "lyricist",
  "composer",
  "translator",
  "arranger",
] as const;

export type CreditRole = (typeof creditRoles)[number];

/** What credits a person. */
export interface CreditTarget {
  readonly kind: "musicWork" | "version";
  readonly id: string;
}

export interface Credit {
  readonly role: CreditRole;
  readonly person: PersonSummary;
}

/** What credits a person, seen from the person. */
export interface PersonCredit {
  readonly role: CreditRole;
  readonly work: Readonly<Pick<MusicWorkSummary, "id" | "title">>;
  /** Null when the work itself credits the person. */
  readonly version: Readonly<
    Pick<Version, "id" | "catalogNumber" | "kind" | "language">
  > | null;
}

const rolesByKind: Readonly<
  Record<CreditTarget["kind"], readonly CreditRole[]>
> = {
  musicWork: ["lyricist", "composer"],
  version: ["translator", "arranger"],
};

/** The roles in which a work or a version credits people. */
export const rolesOf = ({ kind }: CreditTarget): readonly CreditRole[] =>
  rolesByKind[kind];

/** The credits by their role, without a role that has no credit. */
export const byRole = <Item extends Readonly<{ role: CreditRole }>>(
  credits: readonly Item[],
): readonly {
  readonly role: CreditRole;
  readonly credits: readonly Item[];
}[] =>
  creditRoles
    .map((role) => ({
      role,
      credits: credits.filter((credit) => credit.role === role),
    }))
    .filter(
      (group: Readonly<{ credits: readonly Item[] }>) =>
        group.credits.length > 0,
    );

/** Checks the name that an editor typed by the rules of the server. */
export const parsePersonFields = (
  typed: PersonFields,
):
  | { readonly ok: true; readonly value: PersonFields }
  | {
      readonly ok: false;
      readonly invalid: readonly (keyof PersonFields)[];
    } => {
  const name = cleaned(typed.name);
  return name !== "" && isLine(name)
    ? { ok: true, value: { name } }
    : { ok: false, invalid: ["name"] };
};

/** Whether one of the people has the whole name that an editor typed. */
export const hasPersonNamed = (
  people: readonly PersonSummary[],
  typed: string,
): boolean => people.some(({ name }) => name === cleaned(typed));
