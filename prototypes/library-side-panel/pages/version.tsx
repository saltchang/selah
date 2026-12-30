import "../../base.css";
import "../plan.css";
import { find } from "../../data";
import { param, url, useRecents } from "../../lib";
import PageBar from "../components/PageBar";
import VersionView from "../components/VersionView";

export default function VersionPage() {
  const hit = find(param("version"));
  useRecents("library-side-panel", hit.version.number);
  const work = url("work", { work: hit.work.id });
  return (
    <div>
      <PageBar
        back={work}
        trail={[[hit.work.title, work], [`編號 ${hit.version.number}`]]}
      />
      <main className="detail-page">
        <VersionView hit={hit} />
      </main>
    </div>
  );
}
