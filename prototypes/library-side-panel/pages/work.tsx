import "../../base.css";
import "../plan.css";
import { workById } from "../../data";
import { param, url } from "../../lib";
import PageBar from "../components/PageBar";
import WorkView from "../components/WorkView";

export default function WorkPage() {
  const work = workById(param("work"));
  const list =
    sessionStorage.getItem("library-side-panel.list") ?? "search.html";
  return (
    <div>
      <PageBar back={list} trail={[["曲庫", list], [work.title]]} />
      <main className="detail-page">
        <WorkView
          work={work}
          link={({ version, work: id }) =>
            version ? url("version", { version }) : url("work", { work: id })
          }
        />
      </main>
    </div>
  );
}
