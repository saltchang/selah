const lineMaxCharacters = 200;

export const isLine = (text: string): boolean =>
  Array.from(text).length <= lineMaxCharacters && !/\p{Cc}/u.test(text);

const proseMaxCharacters = 10_000;

export const isProse = (text: string): boolean =>
  Array.from(text).length <= proseMaxCharacters &&
  !/\p{Cc}/u.test(text.replaceAll("\n", ""));

export const cleaned = (text: string): string =>
  text
    .replaceAll("\r\n", "\n")
    // The server refuses a tab, which pasted text can hold.
    .replaceAll("\t", " ")
    .normalize("NFC")
    .trim();

/** The fields of `value` that differ from the current ones. A server without the other fields still accepts the change. */
export const changedFields = <Fields extends object>(
  current: Readonly<Fields>,
  value: Readonly<Fields>,
): Partial<Fields> =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([field, content]: readonly [string, unknown]) =>
        content !== current[field as keyof Fields],
    ),
  ) as Partial<Fields>;
