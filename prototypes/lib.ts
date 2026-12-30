import { useEffect, useState } from "react";
import { defaultRecents, facets, find, type Filters } from "./data";

export const param = (name: string) =>
  new URLSearchParams(location.search).get(name);

export function url(
  page: string,
  values: Record<string, string | number | undefined>,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") query.set(key, String(value));
  const text = query.toString();
  return `${page}.html${text ? `?${text}` : ""}`;
}

export function useSearch(initial: Record<string, string> = {}) {
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...initial,
    ...Object.fromEntries(new URLSearchParams(location.search)),
  }));
  const set = (next: Record<string, string>) => {
    const merged = { ...values, ...next };
    for (const key of Object.keys(merged)) if (!merged[key]) delete merged[key];
    setValues(merged);
    history.replaceState(null, "", `?${new URLSearchParams(merged)}`);
  };
  const filters: Filters = Object.fromEntries(
    facets.map(({ id }) => [id, values[id]?.split(",") ?? []]),
  );
  const toggle = (facet: string, value: string) => {
    const now = filters[facet];
    const next = now.includes(value)
      ? now.filter((x) => x !== value)
      : [...now, value];
    set({ [facet]: next.join(",") });
  };
  const clear = (facet?: string) =>
    set(
      Object.fromEntries(
        facets.filter((f) => !facet || f.id === facet).map((f) => [f.id, ""]),
      ),
    );
  const filterCount = Object.values(filters).flat().length;
  return { values, set, filters, toggle, clear, filterCount };
}
export type Search = ReturnType<typeof useSearch>;

export function useRecents(plan: string, opened?: number) {
  const key = `${plan}.recents`;
  const [saved] = useState<[number, string][]>(() => {
    const old =
      JSON.parse(sessionStorage.getItem(key) ?? "null") ?? defaultRecents;
    if (!opened) return old;
    const next = [
      [opened, "剛剛"],
      ...old.filter(([n]: [number]) => n !== opened),
    ];
    sessionStorage.setItem(key, JSON.stringify(next));
    return next as [number, string][];
  });
  return saved.slice(0, 6).map(([number, when]) => ({ ...find(number), when }));
}

export function usePages(count: number) {
  const [page, setPage] = useState(1);
  const go = (step: number) =>
    setPage((now) => Math.min(count, Math.max(1, now + step)));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === "PageDown") go(1);
      if (event.key === "ArrowLeft" || event.key === "PageUp") go(-1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  return { page: Math.min(page, count), go };
}
