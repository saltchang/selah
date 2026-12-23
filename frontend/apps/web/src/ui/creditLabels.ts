import type { CreditRole } from "@selah/core/domain/person";
import type { Message } from "./errors";

export const creditRoleNames: Record<CreditRole, Message> = {
  lyricist: /*i18n*/ { id: "library.credit.lyricist", message: "Lyrics" },
  composer: /*i18n*/ { id: "library.credit.composer", message: "Music" },
  translator: /*i18n*/ {
    id: "library.credit.translator",
    message: "Translation",
  },
  arranger: /*i18n*/ {
    id: "library.credit.arranger",
    message: "Arrangement",
  },
};

export const creditsTitle = /*i18n*/ {
  id: "library.credits.title",
  message: "Credits",
};
