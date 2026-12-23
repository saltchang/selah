import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Link } from "@selah/ui/Link";

/** The title of a work in a list, which opens the work in the side panel. */
export function MusicWorkLink({
  work: { id, title },
}: Readonly<{ work: MusicWorkSummary }>) {
  return (
    <Link
      href={`/works/${id}`}
      routerOptions={{ state: { panel: true }, resetScroll: false }}
    >
      {title}
    </Link>
  );
}
