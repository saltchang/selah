import type { PersonGateway } from "@selah/core/application/person";

const notFound = () =>
  Promise.resolve({ ok: false as const, error: { kind: "notFound" as const } });

/** The people of a server that is older than credits, for a test whose screens do not use them. */
export const noPeople: PersonGateway = {
  find: notFound,
  get: notFound,
  create: notFound,
  update: notFound,
  creditsOf: notFound,
  credits: notFound,
  addCredit: notFound,
  removeCredit: notFound,
};
