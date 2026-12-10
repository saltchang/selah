import { fail } from "k6";
import http from "k6/http";
import exec from "k6/execution";

const baseUrl = __ENV.SELAH_URL || "http://127.0.0.1:8080";
const sessionUrl = `${baseUrl}/api/v1/session`;
const json = { headers: { "Content-Type": "application/json" } };
const credentials = JSON.stringify({
  email: "perf@selah.test",
  password: "correct horse battery staple",
});

// Targets come from docs/architecture/README.md#後端回應時間. Each issue that adds an operation adds it here.
const reads = [
  { name: "health-live", path: "/health/live", p95: 100, p99: 250 },
  { name: "health-ready", path: "/health/ready", p95: 100, p99: 250 },
  {
    name: "list-music-works",
    path: "/api/v1/music-works?limit=50",
    p95: 150,
    p99: 300,
  },
];
const signIn = { name: "sign-in", p95: 500, p99: 1000 };

// The two scenarios add up to the peak request rate of 50 requests per second. One of them is a sign-in.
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
    reads: atRate(49, "read"),
    signIns: atRate(1, "signInOnce"),
  },
  thresholds: Object.fromEntries([
    ["http_req_failed", ["rate==0"]],
    ["dropped_iterations", ["count==0"]],
    ...[...reads, signIn].map(({ name, p95, p99 }) => [
      `http_req_duration{operation:${name}}`,
      [`p(95)<=${p95}`, `p(99)<=${p99}`],
    ]),
  ]),
};

// SELAH_SETUP_TOKEN is the token of a setup link that `selah create-admin --email perf@selah.test` printed.
export function setup() {
  const body = JSON.stringify({
    token: __ENV.SELAH_SETUP_TOKEN,
    password: JSON.parse(credentials).password,
  });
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
  return { cookie: `__Host-selah_session=${session[0].value}` };
}

export function read({ cookie }) {
  const { name, path } = reads[exec.scenario.iterationInTest % reads.length];
  http.get(`${baseUrl}${path}`, {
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
