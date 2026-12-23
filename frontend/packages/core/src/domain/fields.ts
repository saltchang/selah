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

/** Whether two values, such as the lyrics before and after an edit, have the same content. */
export const isSame = (left: unknown, right: unknown): boolean =>
  left === right ||
  (left instanceof Object &&
    right instanceof Object &&
    Object.keys(left).length === Object.keys(right).length &&
    Object.entries(left).every(([name, content]: readonly [string, unknown]) =>
      isSame(content, (right as Readonly<Record<string, unknown>>)[name]),
    ));

/** The fields of `value` that differ from the current ones. A server without the other fields still accepts the change. */
export const changedFields = <Fields extends object>(
  current: Readonly<Fields>,
  value: Readonly<Fields>,
): Partial<Fields> =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([field, content]: readonly [string, unknown]) =>
        !isSame(content, current[field as keyof Fields]),
    ),
  ) as Partial<Fields>;
