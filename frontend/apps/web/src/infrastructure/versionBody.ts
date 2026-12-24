import type { Schemas } from "@selah/api-client";
import type { NewVersion, VersionFields } from "@selah/core/domain/version";

export const toChange = ({
  catalogNumber,
  timeSignature,
  lyrics,
  ...change
}: Readonly<Partial<VersionFields>>): Schemas["VersionChange"] => ({
  ...change,
  ...(catalogNumber === undefined ? {} : { catalog_number: catalogNumber }),
  ...(timeSignature === undefined ? {} : { time_signature: timeSignature }),
  ...(lyrics === undefined ? {} : { lyrics: [...lyrics] }),
});

export const toNewVersion = ({
  catalogNumber,
  ...fields
}: NewVersion): Schemas["NewVersion"] =>
  toChange(catalogNumber === null ? fields : { ...fields, catalogNumber });
