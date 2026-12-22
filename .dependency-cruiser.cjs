// The layer table of docs/architecture/architecture.md#前端分層. A module may import only what a rule below allows.
const CLIENT = "^frontend/apps/[^/]+/src";
const DOMAIN = "^frontend/packages/core/src/domain/";
const APPLICATION = "^frontend/packages/core/src/application/";
const INFRASTRUCTURE = [
  `${CLIENT}/infrastructure/`,
  "^frontend/packages/offline/",
];
const UI = `${CLIENT}/ui/`;
const WEB_UI = "^frontend/apps/web/src/ui/";
const TOKENS = "^frontend/packages/tokens/";
const DS_UI = "^frontend/packages/ui/";
const UI_DOMAIN = "^frontend/packages/ui-domain/";
const DESIGN_SYSTEM = [TOKENS, DS_UI, UI_DOMAIN];
const STORYBOOK = "^frontend/apps/storybook/";
const API_CLIENT = "^frontend/packages/api-client/";
const I18N = "^frontend/packages/i18n/";
const ENTRY = `${CLIENT}/main\\.tsx$`;
// The client's stylesheet: it imports Tailwind CSS and the tokens of @selah/tokens, and only the entry imports it.
const STYLES = `${CLIENT}/styles\\.css$`;
const SCRIPTS = "^frontend/apps/[^/]+/scripts/";
// The build step that renders the sign-in pages of the web client's ui into HTML.
const PRERENDER = "^frontend/apps/web/scripts/(prerender|sign-in-pages)\\.ts$";
const npm = (...packages) => `node_modules/(@types/)?(${packages.join("|")})/`;
// The design system packages may import npm packages, except the router and the translations, which the client owns.
const NPM_FOR_DESIGN_SYSTEM = {
  path: "node_modules/",
  pathNot: npm("@tanstack/react-router", "@lingui/[^/]+"),
};

const allow = (from, to) => ({ from: { path: from }, to: { path: to } });

module.exports = {
  allowed: [
    allow(DOMAIN, DOMAIN),
    allow(APPLICATION, [DOMAIN, APPLICATION]),
    allow(INFRASTRUCTURE, [
      DOMAIN,
      APPLICATION,
      ...INFRASTRUCTURE,
      API_CLIENT,
      npm("@tauri-apps/[^/]+", "pdfjs-dist"),
    ]),
    allow(UI, [
      DOMAIN,
      APPLICATION,
      UI,
      ...DESIGN_SYSTEM,
      I18N,
      npm(
        "react",
        "react-dom",
        "react-aria-components",
        "@tanstack/react-query",
        "@tanstack/react-router",
        "valibot",
        "@lingui/react",
      ),
    ]),
    allow(TOKENS, [TOKENS, npm("style-dictionary")]),
    { from: { path: TOKENS }, to: { dependencyTypes: ["core"] } },
    allow(DS_UI, [DS_UI, TOKENS]),
    { from: { path: DS_UI }, to: NPM_FOR_DESIGN_SYSTEM },
    allow(UI_DOMAIN, [UI_DOMAIN, DS_UI, TOKENS, DOMAIN]),
    { from: { path: UI_DOMAIN }, to: NPM_FOR_DESIGN_SYSTEM },
    // The page stories render the pages of the web client's ui.
    allow(STORYBOOK, [
      STORYBOOK,
      WEB_UI,
      I18N,
      ...DESIGN_SYSTEM,
      "node_modules/",
    ]),
    { from: { path: STORYBOOK }, to: { dependencyTypes: ["core"] } },
    allow(API_CLIENT, [API_CLIENT, npm("openapi-fetch")]),
    allow(I18N, [I18N, npm("@lingui/[^/]+")]),
    allow(ENTRY, [
      DOMAIN,
      APPLICATION,
      ...INFRASTRUCTURE,
      UI,
      I18N,
      STYLES,
      npm("react", "react-dom"),
    ]),
    allow(SCRIPTS, SCRIPTS),
    allow(PRERENDER, [UI, I18N, npm("vite", "vitest")]),
    { from: { path: SCRIPTS }, to: { dependencyTypes: ["core"] } },
  ],
  allowedSeverity: "error",
  forbidden: [
    {
      name: "relative-import-outside-package",
      comment:
        "A package imports another package only by its name, through that package's exports.",
      severity: "error",
      from: { path: "^(frontend/[^/]+/[^/]+/)" },
      to: { dependencyTypes: ["local"], pathNot: "^$1" },
    },
  ],
  options: {
    // shortcut: swc does not report a type written as `import("…").Type`; check it once dependency-cruiser can use the TypeScript compiler.
    parser: "swc",
    tsPreCompilationDeps: true,
    // Resolves the workspace packages through their package.json exports to their files under frontend/packages/.
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "default"],
      extensions: [".ts", ".tsx", ".d.ts", ".js"],
    },
    doNotFollow: { path: "node_modules" },
    // Tool configuration files and the output of storybook build sit outside the layers.
    // shortcut: tests are not checked, so a test can import across layers; check them once a layer has tests that could.
    exclude: {
      path: [
        "\\.test\\.tsx?$",
        "^frontend/apps/[^/]+/e2e/",
        "^frontend/apps/[^/]+/[^/]+\\.config\\.ts$",
        "^frontend/apps/storybook/storybook-static/",
        "^frontend/apps/[^/]+/dist/",
      ],
    },
  },
};
