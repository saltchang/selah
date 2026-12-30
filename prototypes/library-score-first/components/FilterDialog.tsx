import { useRef } from "react";
import Button from "../../components/Button";
import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import { facets } from "../../data";
import type { Search } from "../../lib";

export default function FilterDialog({ search }: { search: Search }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div data-pz="FilterDialog">
      <Button pz="filter" onClick={() => dialog.current?.showModal()}>
        <Icon name="filter" />
        篩選{search.filterCount > 0 && `（${search.filterCount}）`}
      </Button>
      <dialog
        ref={dialog}
        className="sheet-dialog"
        aria-labelledby="filter-title"
        onClick={(event) =>
          event.target === dialog.current && dialog.current.close()
        }
      >
        <div className="sheet-body">
          <h1 id="filter-title">篩選</h1>
          {facets.map(({ id, label, options }) => (
            <section key={id}>
              <h2 className="eyebrow">{label}</h2>
              <div className="chips">
                {options.map(({ value, label: text }) => (
                  <Chip
                    key={value}
                    pz={id}
                    on={search.filters[id].includes(value)}
                    onClick={() => search.toggle(id, value)}
                  >
                    {text}
                  </Chip>
                ))}
              </div>
            </section>
          ))}
          <div className="sheet-actions">
            <Button pz="clear" look="plain" onClick={() => search.clear()}>
              清除全部
            </Button>
            <Button
              pz="done"
              look="primary"
              onClick={() => dialog.current?.close()}
            >
              看結果
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
