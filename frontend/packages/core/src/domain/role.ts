/** What a member may do (docs/architecture/security.md#角色與權限). */
export type Role = "administrator" | "editor" | "contributor" | "viewer";

export const roles: readonly Role[] = [
  "administrator",
  "editor",
  "contributor",
  "viewer",
];

export const canChangeMusicWorks = (role: Role): boolean =>
  role === "administrator" || role === "editor";
