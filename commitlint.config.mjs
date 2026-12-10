export default {
  extends: ["@commitlint/config-conventional"],
  plugins: [
    {
      rules: {
        "subject-no-cjk-full-stop": ({ subject }) => [
          !subject?.endsWith("。"),
          "subject may not end with 。",
        ],
      },
    },
  ],
  rules: {
    "subject-no-cjk-full-stop": [2, "always"],
    "scope-enum": [
      2,
      "always",
      [
        "backend",
        "web",
        "app",
        "core",
        "ui",
        "api-client",
        "offline",
        "i18n",
        "openapi-gen",
        "openapi",
        "deploy",
        "architecture",
        "self-hosting",
        "deps",
      ],
    ],
  },
};
