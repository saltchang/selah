/** The h1 of a screen, which the focus moves to after a navigation. */
export function PageTitle({ children }: { readonly children: string }) {
  return (
    <h1 className="font-sans text-fs-2xl font-semibold text-ink">{children}</h1>
  );
}
