import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Link } from "@selah/ui/Link";
import { inPanel } from "./recordLink";

/** The title of a work in the list of all the works, which opens the work in the side panel. */
export function MusicWorkLink({
  work: { id, title },
}: Readonly<{ work: MusicWorkSummary }>) {
  return (
    <Link href={`/works/${id}`} routerOptions={inPanel(1)}>
      {title}
    </Link>
  );
}
