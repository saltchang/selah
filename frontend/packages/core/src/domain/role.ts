/** What a member can do (docs/architecture/security.md#角色與權限). */
export type Role = "administrator" | "editor" | "contributor" | "viewer";

export const roles: readonly Role[] = [
  "administrator",
  "editor",
  "contributor",
  "viewer",
];
