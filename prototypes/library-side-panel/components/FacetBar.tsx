import Chip from "../../components/Chip";
import Icon from "../../components/Icon";
import { facets, optionLabel } from "../../data";
import type { Search } from "../../lib";

export default function FacetBar({ search }: { search: Search }) {
  return (
    <div
      data-pz="FacetBar"
      className="chips chips-scroll"
      role="group"
      aria-label="篩選"
    >
      {facets.map(({ id, label, options }) => {
        const chosen = search.filters[id];
        return (
          <div key={id} className="facet">
            <Chip pz={id} on={chosen.length > 0} popoverTarget={`facet-${id}`}>
              {label}
              {chosen.length > 0 && `：${optionLabel(id, chosen[0])}`}
              {chosen.length > 1 && ` +${chosen.length - 1}`}
              <Icon name="down" />
            </Chip>
            <div id={`facet-${id}`} popover="auto" className="menu">
              {options.map((option) => (
                <label key={option.value}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(option.value)}
                    onChange={() => search.toggle(id, option.value)}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </div>
        );
      })}
      {search.filterCount > 0 && (
        <Chip pz="clear" dashed onClick={() => search.clear()}>
          清除全部
        </Chip>
      )}
    </div>
  );
}
