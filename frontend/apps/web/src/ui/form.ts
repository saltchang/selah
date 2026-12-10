/** The text of a form field. A missing field or a file reads as empty. */
export const textOf = (form: Readonly<FormData>, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};
