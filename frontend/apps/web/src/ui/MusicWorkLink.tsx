import type { MusicWorkName } from "@selah/core/domain/library";
import { Link } from "@selah/ui/Link";
import { inPanel } from "./recordLink";
import type { SearchParams } from "./searchParams";

/** The title of a work in a list, which opens the work in the side panel over the search `under` or the home page. */
export function MusicWorkLink({
  work: { id, title },
  under,
}: Readonly<{ work: MusicWorkName; under?: SearchParams }>) {
  return (
    <Link href={`/works/${id}`} routerOptions={inPanel(1, under)}>
      {title}
    </Link>
  );
}
