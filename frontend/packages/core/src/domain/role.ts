/** What a member may do (docs/architecture/security.md#角色與權限). */
export type Role = "administrator" | "editor" | "contributor" | "viewer";

export const roles: readonly Role[] = [
  "administrator",
  "editor",
  "contributor",
  "viewer",
];

/** Whether the role may create and change works and versions. */
export const canChangeMusicWorks = (role: Role): boolean =>
  role === "administrator" || role === "editor";

/** Whether the role may delete works and versions. */
export const canDeleteMusicWorks = (role: Role): boolean =>
  role === "administrator";
