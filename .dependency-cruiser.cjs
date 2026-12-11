// The layer table of docs/architecture/architecture.md#前端分層. A module may import only what a rule below allows.
const CLIENT = "^frontend/apps/[^/]+/src";
const DOMAIN = "^frontend/packages/core/src/domain/";
const APPLICATION = "^frontend/packages/core/src/application/";
const INFRASTRUCTURE = [
  `${CLIENT}/infrastructure/`,
  "^frontend/packages/offline/",
];
const UI = [`${CLIENT}/ui/`, "^frontend/packages/ui/"];
const API_CLIENT = "^frontend/packages/api-client/";
const I18N = "^frontend/packages/i18n/";
const ENTRY = `${CLIENT}/main\\.tsx$`;
const SCRIPTS = "^frontend/apps/[^/]+/scripts/";
const npm = (...packages) => `node_modules/(@types/)?(${packages.join("|")})/`;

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
      ...UI,
      I18N,
      npm(
        "react",
        "react-dom",
        "react-aria-components",
        "@tanstack/react-query",
        "@lingui/react",
      ),
    ]),
    allow(API_CLIENT, [API_CLIENT, npm("openapi-fetch")]),
    allow(I18N, [I18N, npm("@lingui/[^/]+")]),
    allow(ENTRY, [
      DOMAIN,
      APPLICATION,
      ...INFRASTRUCTURE,
      ...UI,
      I18N,
      npm("react", "react-dom"),
    ]),
    allow(SCRIPTS, SCRIPTS),
    { from: { path: SCRIPTS }, to: { dependencyTypes: ["core"] } },
  ],
  allowedSeverity: "error",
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
    // Tool configuration files sit outside the layers.
    // shortcut: tests are not checked, so a test can import across layers; check them once a layer has tests that could.
    exclude: {
      path: [
        "\\.test\\.tsx?$",
        "^frontend/apps/[^/]+/e2e/",
        "^frontend/apps/[^/]+/[^/]+\\.config\\.ts$",
      ],
    },
  },
};
