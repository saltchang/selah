import { useEffect, useState } from "react";

const pauseBeforeSearch = 300;

/** The value once it stays the same for a moment, so a search does not run for each letter. */
export const useSettled = (value: string): string => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), pauseBeforeSearch);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
};
