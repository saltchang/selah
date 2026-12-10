import http from "k6/http";
import exec from "k6/execution";

const baseUrl = __ENV.SELAH_URL || "http://127.0.0.1:8080";

// Targets come from docs/architecture/README.md#後端回應時間. Each issue that adds an operation adds it here.
const operations = [
  { name: "health-live", path: "/health/live", p95: 100, p99: 250 },
  { name: "health-ready", path: "/health/ready", p95: 100, p99: 250 },
  {
    name: "list-music-works",
    path: "/api/v1/music-works?limit=50",
    p95: 150,
    p99: 300,
  },
];

export const options = {
  scenarios: {
    peak: {
      executor: "constant-arrival-rate",
      rate: 50,
      timeUnit: "1s",
      duration: "1m",
      preAllocatedVUs: 50,
      maxVUs: 200,
    },
  },
  thresholds: Object.fromEntries([
    ["http_req_failed", ["rate==0"]],
    ["dropped_iterations", ["count==0"]],
    ...operations.map(({ name, p95, p99 }) => [
      `http_req_duration{operation:${name}}`,
      [`p(95)<=${p95}`, `p(99)<=${p99}`],
    ]),
  ]),
};

export default function () {
  const { name, path } =
    operations[exec.scenario.iterationInTest % operations.length];
  http.get(`${baseUrl}${path}`, { tags: { operation: name } });
}
