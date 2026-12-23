import type { Role } from "@selah/core/domain/role";
import type { Message } from "./errors";

export const roleNames: Record<Role, Message> = {
  administrator: /*i18n*/ {
    id: "identity.role.administrator",
    message: "Administrator",
  },
  editor: /*i18n*/ { id: "identity.role.editor", message: "Editor" },
  contributor: /*i18n*/ {
    id: "identity.role.contributor",
    message: "Contributor",
  },
  viewer: /*i18n*/ { id: "identity.role.viewer", message: "Viewer" },
};

export const roleHints: Record<Role, Message> = {
  administrator: /*i18n*/ {
    id: "identity.role.administrator.hint",
    message: "Manages members and everything an editor does",
  },
  editor: /*i18n*/ {
    id: "identity.role.editor.hint",
    message: "Adds and changes music works and score files",
  },
  contributor: /*i18n*/ {
    id: "identity.role.contributor.hint",
    message: "Creates playlists, comments and reports",
  },
  viewer: /*i18n*/ {
    id: "identity.role.viewer.hint",
    message: "Reads music works and score files",
  },
};
