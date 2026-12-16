import { useLingui } from "@lingui/react";
import { Link } from "@selah/ui/Link";

const messages = {
  notFoundTitle: /*i18n*/ {
    id: "route.notFound.title",
    message: "Page not found",
  },
  notFoundBody: /*i18n*/ {
    id: "route.notFound.body",
    message: "This URL has no page, or you cannot open it.",
  },
  home: /*i18n*/ { id: "route.notFound.home", message: "Go to the home page" },
};

/** The page of a URL that has no screen, or one that the member cannot open. */
export default function NotFound() {
  const { _ } = useLingui();
  return (
    <section>
      <h1>{_(messages.notFoundTitle)}</h1>
      <p>{_(messages.notFoundBody)}</p>
      <p>
        <Link href="/">{_(messages.home)}</Link>
      </p>
    </section>
  );
}
