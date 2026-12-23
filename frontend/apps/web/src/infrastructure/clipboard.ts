/** Copies the text to the clipboard. Resolves to false when the browser refuses or, without HTTPS, has no clipboard. */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
