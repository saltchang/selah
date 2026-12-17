import { join } from "node:path";

/**
 * Writes every sign-in page into `dist`, which holds the built `index.html`. The pages render in jsdom, with the browser
 * builds of TanStack Router, so the HTML is what the client renders and hydrates.
 */
export const prerenderSignInPages = async (dist: string): Promise<void> => {
  const { builtinEnvironments } = await import("vitest/runtime");
  const environment = await builtinEnvironments.jsdom.setup(globalThis, {
    jsdom: { url: "http://localhost/" },
  });
  const { createServer } = await import("vite");
  const server = await createServer({
    root: join(import.meta.dirname, ".."),
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false },
    ssr: {
      noExternal: [/^@tanstack\//u],
      resolve: { conditions: ["browser", "module", "development|production"] },
    },
  });
  try {
    const { renderSignInPage } = (await server.ssrLoadModule(
      "/src/ui/prerender.tsx",
    )) as typeof import("../src/ui/prerender");
    const { signInPages, writeSignInPages } = (await server.ssrLoadModule(
      "/scripts/sign-in-pages.ts",
    )) as typeof import("./sign-in-pages");
    const roots: string[] = [];
    // One page at a time: the pages share the active locale.
    for (const { page, path } of signInPages)
      roots.push(await renderSignInPage(page, path));
    writeSignInPages(dist, roots);
  } finally {
    await server.close();
    await environment.teardown(globalThis);
  }
};

if (import.meta.main) {
  await prerenderSignInPages(join(import.meta.dirname, "..", "dist"));
  // The query cache of each rendered page keeps a timer for 5 minutes.
  process.exit();
}
