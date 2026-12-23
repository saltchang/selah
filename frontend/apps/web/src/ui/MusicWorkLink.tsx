import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Link } from "@selah/ui/Link";
import { inPanel, type Listed } from "./recordLink";

/** The title of a work in a list, which opens the work in the side panel. */
export function MusicWorkLink({
  work: { id, title },
  under,
}: Readonly<{
  work: MusicWorkSummary;
  /** What the page lists. Absent in the list of all the works. */
  under?: Listed | undefined;
}>) {
  return (
    <Link href={`/works/${id}`} routerOptions={inPanel(1, under)}>
      {title}
    </Link>
  );
}
