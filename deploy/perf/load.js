import { fail } from "k6";
import http from "k6/http";
import exec from "k6/execution";

const baseUrl = __ENV.SELAH_URL || "http://127.0.0.1:8080";
const sessionUrl = `${baseUrl}/api/v1/session`;
const json = { headers: { "Content-Type": "application/json" } };
const password = "correct horse battery staple";
const credentials = JSON.stringify({ email: "perf@selah.test", password });

// The JBIG2 and JPEG 2000 test score of the E2E tests. The setup uploads it, and the reads download it.
const scorePdf = open("../../frontend/apps/web/e2e/scores/jbig2-jpx.pdf", "b");

// Targets come from docs/architecture/README.md#後端回應時間. Each issue that adds an operation adds it here.
// A read without a path reads the score file that the setup uploaded; `metric` names what its targets measure.
const reads = [
  { name: "health-live", path: "/health/live", p95: 100, p99: 250 },
  { name: "health-ready", path: "/health/ready", p95: 100, p99: 250 },
  {
    name: "list-music-works",
    path: "/api/v1/music-works?limit=50",
    p95: 150,
    p99: 300,
  },
  {
    name: "list-members",
    path: "/api/v1/members?limit=50",
    p95: 150,
    p99: 300,
  },
  {
    name: "list-invitations",
    path: "/api/v1/invitations?limit=50",
    p95: 150,
    p99: 300,
  },
  {
    name: "score-file-first-byte",
    path: null,
    p95: 200,
    p99: 400,
    metric: "http_req_waiting",
  },
];
const update = { name: "update-music-work", p95: 200, p99: 400 };
const resend = { name: "resend-invitation", p95: 200, p99: 400 };
const signIn = { name: "sign-in", p95: 500, p99: 1000 };

// The scenarios add up to the peak request rate of 50 requests per second. One of them is a sign-in.
const atRate = (rate, run) => ({
  executor: "constant-arrival-rate",
  exec: run,
  rate,
  timeUnit: "1s",
  duration: "1m",
  preAllocatedVUs: rate,
  maxVUs: rate * 4,
});

export const options = {
  scenarios: {
    reads: atRate(37, "read"),
    updates: atRate(6, "updateOwnWork"),
    resends: atRate(6, "resendOwnInvitation"),
    signIns: atRate(1, "signInOnce"),
  },
  thresholds: Object.fromEntries([
    ["http_req_failed", ["rate==0"]],
    ["dropped_iterations", ["count==0"]],
    ...[...reads, update, resend, signIn].map(({ name, p95, p99, metric }) => [
      `${metric ?? "http_req_duration"}{operation:${name}}`,
      [`p(95)<=${p95}`, `p(99)<=${p99}`],
    ]),
  ]),
};

// SELAH_SETUP_TOKEN is the token of a setup link that `selah create-admin --email perf@selah.test` printed.
export function setup() {
  const body = JSON.stringify({ token: __ENV.SELAH_SETUP_TOKEN, password });
  const set = http.post(`${baseUrl}/api/v1/password-setup`, body, json);
  if (set.status !== 204) {
    fail(
      `password setup answered ${set.status}; set SELAH_SETUP_TOKEN to the token of a new setup link`,
    );
  }
  const session = http.post(sessionUrl, credentials, json).cookies[
    "__Host-selah_session"
  ];
  if (!session) fail("sign-in set no session cookie");
  // k6 does not send a Secure cookie over http, so each request carries the header.
  const cookie = `__Host-selah_session=${session[0].value}`;
  return { cookie, scoreFilePath: uploadScore(cookie) };
}

// Uploads the test score to the first version of the first work, and returns the path that downloads it.
const uploadScore = (cookie) => {
  const headers = { Cookie: cookie };
  const [work] = http
    .get(`${baseUrl}/api/v1/music-works?limit=1`, { headers })
    .json("items");
  const [version] = http
    .get(`${baseUrl}/api/v1/music-works/${work.id}/versions`, { headers })
    .json("items");
  const uploaded = http.put(
    `${baseUrl}/api/v1/versions/${version.id}/score-files/staff`,
    scorePdf,
    { headers: { ...headers, "Content-Type": "application/pdf" } },
  );
  if (uploaded.status !== 200) fail(`upload answered ${uploaded.status}`);
  return `/api/v1/score-files/${uploaded.json("id")}/content`;
};

export function read({ cookie, scoreFilePath }) {
  const { name, path } = reads[exec.scenario.iterationInTest % reads.length];
  http.get(`${baseUrl}${path ?? scoreFilePath}`, {
    headers: { Cookie: cookie },
    tags: { operation: name },
  });
}

export function signInOnce() {
  http.post(sessionUrl, credentials, {
    ...json,
    tags: { operation: signIn.name },
  });
}

// Each VU changes only the work it created, so no two requests race for one revision and none answers 412.
let ownWork = null;

const createOwnWork = (cookie) => {
  const created = http.post(
    `${baseUrl}/api/v1/music-works`,
    JSON.stringify({ title: `perf ${exec.vu.idInTest}` }),
    {
      headers: { ...json.headers, Cookie: cookie },
      tags: { operation: "create-music-work" },
    },
  );
  if (created.status !== 201) fail(`create answered ${created.status}`);
  return created.json();
};

export function updateOwnWork({ cookie }) {
  ownWork ??= createOwnWork(cookie);
  const changed = http.patch(
    `${baseUrl}/api/v1/music-works/${ownWork.id}`,
    JSON.stringify({ title: `perf ${exec.scenario.iterationInTest}` }),
    {
      headers: {
        "Content-Type": "application/merge-patch+json",
        "If-Match": `"${ownWork.revision}"`,
        Cookie: cookie,
      },
      tags: { operation: update.name },
    },
  );
  if (changed.status === 200) ownWork = changed.json();
}

let ownInvitation = null;

const createOwnInvitation = (cookie) => {
  const email = `perf-${exec.vu.idInTest}@selah.test`;
  const created = http.post(
    `${baseUrl}/api/v1/invitations`,
    JSON.stringify({ email, role: "viewer" }),
    {
      headers: { ...json.headers, Cookie: cookie },
      tags: { operation: "create-invitation" },
    },
  );
  if (created.status !== 201) fail(`invite answered ${created.status}`);
  return created.json();
};

export function resendOwnInvitation({ cookie }) {
  ownInvitation ??= createOwnInvitation(cookie);
  http.post(`${baseUrl}/api/v1/invitations/${ownInvitation.id}/mail`, null, {
    headers: { Cookie: cookie },
    tags: { operation: resend.name },
  });
}
