import type { LibraryActions } from "./MusicWorkList";
import { Routes, WebSignIn, type WebPages } from "./routes";

/** The web client: the shared routes, with the web sign-in page and the pages that a link opens. */
export function App({
  library,
  ...web
}: WebPages & { readonly library: LibraryActions }) {
  return (
    <Routes
      client={{
        library,
        signOut: web.identity.signOut,
        SignInScreen: WebSignIn,
        guest: false,
        web,
      }}
    />
  );
}
