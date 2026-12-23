import { locales, type Locale } from "@selah/i18n";
import * as v from "valibot";
import type { SignInProvider } from "@selah/core/application/identity";

/** The ID of the JSON script in a prerendered sign-in page. */
export const signInPageId = "sign-in-page";

/** What the build prerendered a sign-in page for. */
export interface SignInPage {
  readonly locale: Locale;
  readonly signInLink: boolean;
  readonly passkey: boolean;
  readonly providers: readonly SignInProvider[];
}

const page = v.object({
  locale: v.picklist(locales),
  signInLink: v.boolean(),
  passkey: v.boolean(),
  providers: v.array(v.picklist(["google"])),
});

/** The prerendered sign-in page that the server sent, or null when it sent `index.html`. */
export const signInPageOf = (
  document: Readonly<Pick<Document, "getElementById">>,
): SignInPage | null => {
  const text = document.getElementById(signInPageId)?.textContent;
  if (text === undefined || text === null) return null;
  try {
    const parsed = v.safeParse(page, JSON.parse(text));
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
};
