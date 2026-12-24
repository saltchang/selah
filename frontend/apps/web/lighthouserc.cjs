const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// The sign-in of e2e/member.setup.ts saved this session. Without it, `/` is the sign-in page instead of the home page.
const { cookies } = JSON.parse(
  readFileSync(join(__dirname, "test-results", "member-session.json"), "utf8"),
);

module.exports = {
  ci: {
    collect: {
      url: ["http://127.0.0.1:8080/"],
      numberOfRuns: 3,
      settings: {
        chromeFlags: "--headless=new --no-sandbox",
        extraHeaders: JSON.stringify({
          Cookie: cookies
            .map((cookie) => `${cookie.name}=${cookie.value}`)
            .join("; "),
        }),
      },
    },
    assert: {
      assertions: {
        "largest-contentful-paint": [
          "error",
          { maxNumericValue: 2500, aggregationMethod: "median-run" },
        ],
        "cumulative-layout-shift": [
          "error",
          { maxNumericValue: 0.1, aggregationMethod: "median-run" },
        ],
        "total-blocking-time": [
          "warn",
          { maxNumericValue: 200, aggregationMethod: "median-run" },
        ],
      },
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci/reports" },
  },
};
