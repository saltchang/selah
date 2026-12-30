import "../../base.css";
import "../plan.css";
import { find } from "../../data";
import { url, useSearch } from "../../lib";
import ListPane from "../components/ListPane";
import WelcomePane from "../components/WelcomePane";
import WorkPane from "../components/WorkPane";

export default function LibraryPage() {
  const state = useSearch();
  const { version } = state.values;
  const hit = version ? find(version) : undefined;
  const searching = state.values.q || state.filterCount > 0;
  const link = (next: Record<string, string | number>) =>
    url("library", { ...state.values, version: "", ...next });
  return (
    <div
      className={`split ${hit ? "split-open" : ""} ${searching ? "split-searching" : ""}`}
    >
      <ListPane state={state} selected={hit?.work.id} link={link} />
      {hit ? (
        <WorkPane hit={hit} back={link({})} link={link} />
      ) : (
        <WelcomePane link={link} />
      )}
    </div>
  );
}
