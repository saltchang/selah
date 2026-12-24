import type { ClientRouter } from "web/ui/routes";

type RoutePath = Exclude<keyof ClientRouter["routesByPath"], "">;

/** The story of the page that each route of the client shows. A route without a story fails the type check. */
export const routeStories: Readonly<Record<RoutePath, string>> = {
  "/": "pages-musicworklist--default",
  "/search": "pages-search--default",
  "/settings": "pages-settings--default",
  "/admin/members": "pages-adminmembers--default",
  "/works/new": "pages-newmusicwork--default",
  "/works/$workId": "pages-musicworkdetail--default",
  "/versions/$versionId": "pages-versiondetail--default",
  "/versions/$versionId/lyrics": "pages-versionlyrics--default",
  "/versions/$versionId/score": "pages-versionscore--default",
  "/versions/$versionId/service": "pages-versionservice--default",
  "/people/$personId": "pages-persondetail--default",
  "/app-sign-in": "pages-appsignin--default",
  "/invitation": "pages-acceptinvitation--default",
  "/setup-password": "pages-setpassword--default",
  "/sign-in-link": "pages-signinwithlink--default",
  "/sign-in-failed": "pages-signin--provider-failed",
};
