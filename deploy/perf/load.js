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
// A read without a path has it in the `paths` of the setup, by its name; `metric` names what its targets measure.
const reads = [
  { name: "health-live", path: "/health/live", p95: 100, p99: 250 },
  { name: "health-ready", path: "/health/ready", p95: 100, p99: 250 },
  {
    name: "list-music-works",
    path: "/api/v1/music-works?limit=50",
    p95: 150,
    p99: 300,
  },
  { name: "totp-status", path: "/api/v1/totp", p95: 100, p99: 250 },
  { name: "list-passkeys", path: "/api/v1/passkeys", p95: 150, p99: 300 },
  { name: "get-music-work", p95: 100, p99: 250 },
  { name: "get-version", p95: 100, p99: 250 },
  {
    name: "list-recent-versions",
    path: "/api/v1/recent-versions",
    p95: 150,
    p99: 300,
  },
  { name: "list-themes", path: "/api/v1/themes", p95: 150, p99: 300 },
  { name: "list-works-with-theme", p95: 150, p99: 300 },
  { name: "list-themes-of-work", p95: 150, p99: 300 },
  { name: "list-scripture-references", p95: 150, p99: 300 },
  { name: "list-related-works", p95: 150, p99: 300 },
  { name: "list-music-work-credits", p95: 150, p99: 300 },
  { name: "get-person", p95: 100, p99: 250 },
  { name: "list-person-credits", p95: 150, p99: 300 },
  // The text matches all 5,000 people.
  {
    name: "list-people",
    path: `/api/v1/people?q=${encodeURIComponent("示範作者")}`,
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
  // Both texts match all 5,000 works, which is the most that a search has to put in order.
  {
    name: "search-english",
    path: "/api/v1/search?q=music",
    p95: 300,
    p99: 600,
  },
  {
    name: "search-chinese",
    path: `/api/v1/search?q=${encodeURIComponent("詩歌")}`,
    p95: 300,
    p99: 600,
  },
  // Half of the seeded versions have these lyrics, and no title or subtitle does.
  {
    name: "search-lyrics",
    path: `/api/v1/search?q=${encodeURIComponent("唱")}`,
    p95: 300,
    p99: 600,
  },
  // The same texts as the searches above.
  {
    name: "suggest-english",
    path: "/api/v1/search/suggestions?q=music",
    p95: 300,
    p99: 600,
  },
  {
    name: "suggest-chinese",
    path: `/api/v1/search/suggestions?q=${encodeURIComponent("詩歌")}`,
    p95: 300,
    p99: 600,
  },
  {
    name: "suggest-lyrics",
    path: `/api/v1/search/suggestions?q=${encodeURIComponent("唱")}`,
    p95: 300,
    p99: 600,
  },
  // The filters match a version of all 5,000 works. deploy/perf/seed.sql has the theme and the score files.
  {
    name: "search-filters",
    path: "/api/v1/search?key=Eb&key=D&language=zh-Hant&time_signature=3%2F4",
    p95: 300,
    p99: 600,
  },
  {
    name: "search-every-filter",
    path: "/api/v1/search?key=Eb&key=D&language=zh-Hant&time_signature=3%2F4&min_bpm=70&max_bpm=90&theme=perf%20filter&score_type=lead",
    p95: 300,
    p99: 600,
  },
  {
    name: "search-text-and-filters",
    path: `/api/v1/search?q=${encodeURIComponent("詩歌")}&language=nan&min_bpm=70&max_bpm=90`,
    p95: 300,
    p99: 600,
  },
  {
    name: "search-filter-options",
    path: "/api/v1/search/filters",
    p95: 300,
    p99: 600,
  },
  {
    name: "score-file-first-byte",
    p95: 200,
    p99: 400,
    metric: "http_req_waiting",
  },
];
const update = { name: "update-music-work", p95: 200, p99: 400 };
const updateVersion = { name: "update-version", p95: 200, p99: 400 };
const changeLinks = { name: "change-work-links", p95: 200, p99: 400 };
const updatePerson = { name: "update-person", p95: 200, p99: 400 };
const addCredit = { name: "add-credit", p95: 200, p99: 400 };
const recordRecent = { name: "record-recent-version", p95: 200, p99: 400 };
const resend = { name: "resend-invitation", p95: 200, p99: 400 };
const createWork = { name: "create-music-work", p95: 200, p99: 400 };
const createVersion = { name: "create-version", p95: 200, p99: 400 };
const deleteVersion = { name: "delete-version", p95: 200, p99: 400 };
const deleteWork = { name: "delete-music-work", p95: 200, p99: 400 };
const signIn = { name: "sign-in", p95: 500, p99: 1000 };

// The scenarios add up to the peak request rate of 50 requests per second. The server admits 20 sign-ins per minute from
// one client address (CLIENT_LIMIT in backend/crates/api/src/lib.rs), and the setup signs in once.
const atRate = (rate, run, timeUnit = "1s") => ({
  executor: "constant-arrival-rate",
  exec: run,
  rate,
  timeUnit,
  duration: "1m",
  preAllocatedVUs: rate,
  maxVUs: rate * 4,
});

export const options = {
  scenarios: {
    reads: atRate(24, "read"),
    updates: atRate(4, "updateOwnWork"),
    versionUpdates: atRate(4, "updateOwnVersion"),
    linkChanges: atRate(4, "changeOwnLinks"),
    personUpdates: atRate(2, "updateOwnPerson"),
    // Each iteration sends four requests.
    libraryChanges: atRate(1, "createAndDelete"),
    credits: atRate(2, "creditOwnPerson"),
    resends: atRate(4, "resendOwnInvitation"),
    recentVersions: atRate(2, "recordRecentVersion"),
    signIns: atRate(15, "signInOnce", "1m"),
  },
  thresholds: Object.fromEntries([
    ["http_req_failed", ["rate==0"]],
    ["dropped_iterations", ["count==0"]],
    ...[
      ...reads,
      update,
      updateVersion,
      changeLinks,
      updatePerson,
      addCredit,
      recordRecent,
      createWork,
      createVersion,
      deleteVersion,
      deleteWork,
      resend,
      signIn,
    ].map(({ name, p95, p99, metric }) => [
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
  const recent = recentVersions(cookie);
  return { cookie, paths: setupPaths(cookie), recent };
}

const perfTheme = "perf theme";
const perfReference = {
  book: "PSA",
  start_chapter: 23,
  start_verse: 1,
  end_chapter: 23,
  end_verse: 6,
};

const createPerson = (cookie, name) => {
  const created = http.post(
    `${baseUrl}/api/v1/people`,
    JSON.stringify({ name }),
    {
      headers: { ...json.headers, Cookie: cookie },
      tags: { operation: "create-person" },
    },
  );
  if (created.status !== 201) fail(`create person answered ${created.status}`);
  return created.json();
};

const credit = (cookie, work, person, operation) =>
  http.put(
    `${baseUrl}/api/v1/music-works/${work.id}/credits/lyricist/${person.id}`,
    null,
    { headers: { Cookie: cookie }, tags: { operation } },
  );

const recordVersion = (cookie, id, operation) =>
  http.put(`${baseUrl}/api/v1/recent-versions/${id}`, null, {
    headers: { Cookie: cookie },
    tags: { operation },
  });

// Records one version more than the server keeps, so every later record deletes a row. Returns their IDs.
const recentVersions = (cookie) => {
  const headers = { Cookie: cookie };
  const works = http
    .get(`${baseUrl}/api/v1/music-works?limit=21`, { headers })
    .json("items");
  return works.map((work) => {
    const [{ id }] = http
      .get(`${baseUrl}/api/v1/music-works/${work.id}/versions`, { headers })
      .json("items");
    const recorded = recordVersion(cookie, id, "setup-recent-version");
    if (recorded.status !== 204) fail(`recent answered ${recorded.status}`);
    return id;
  });
};

// Uploads the test score to the first version of the first work, and gives the work a theme, a scripture reference, a
// related work and a credit. Returns the paths that read them.
const setupPaths = (cookie) => {
  const headers = { Cookie: cookie };
  const [work, other] = http
    .get(`${baseUrl}/api/v1/music-works?limit=2`, { headers })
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
  const workPath = `/api/v1/music-works/${work.id}`;
  const links = {
    themes: { name: perfTheme },
    "scripture-references": perfReference,
    "related-works": { music_work_id: other.id },
  };
  for (const [kind, body] of Object.entries(links)) {
    const added = http.post(
      `${baseUrl}${workPath}/${kind}`,
      JSON.stringify(body),
      { headers: { ...json.headers, ...headers } },
    );
    if (added.status >= 300) fail(`${kind} answered ${added.status}`);
  }
  const person = createPerson(cookie, "perf reads");
  const credited = credit(cookie, work, person, "setup-credit");
  if (credited.status !== 204) fail(`credit answered ${credited.status}`);
  return {
    "get-music-work": workPath,
    "list-works-with-theme": `/api/v1/music-works?limit=50&theme=${encodeURIComponent(perfTheme)}`,
    "list-themes-of-work": `${workPath}/themes`,
    "list-scripture-references": `${workPath}/scripture-references`,
    "list-related-works": `${workPath}/related-works`,
    "get-version": `/api/v1/versions/${version.id}`,
    "list-music-work-credits": `/api/v1/music-works/${work.id}/credits`,
    "get-person": `/api/v1/people/${person.id}`,
    "list-person-credits": `/api/v1/people/${person.id}/credits?limit=50`,
    "score-file-first-byte": `/api/v1/score-files/${uploaded.json("id")}/content`,
  };
};

export function read({ cookie, paths }) {
  const { name, path } = reads[exec.scenario.iterationInTest % reads.length];
  http.get(`${baseUrl}${path ?? paths[name]}`, {
    headers: { Cookie: cookie },
    tags: { operation: name },
  });
}

export function recordRecentVersion({ cookie, recent }) {
  const id = recent[exec.scenario.iterationInTest % recent.length];
  recordVersion(cookie, id, recordRecent.name);
}

export function signInOnce() {
  http.post(sessionUrl, credentials, {
    ...json,
    tags: { operation: signIn.name },
  });
}

const background = "A paragraph of the background.\n\n".repeat(30);

// Each VU changes only the work or the version it created, so no two requests race for one revision and none answers 412.
let ownWork = null;
let ownVersion = null;

const create = (cookie, { name }, path, body) => {
  const created = http.post(`${baseUrl}${path}`, JSON.stringify(body), {
    headers: { ...json.headers, Cookie: cookie },
    tags: { operation: name },
  });
  if (created.status !== 201) fail(`${name} answered ${created.status}`);
  return created.json();
};

const createOwnWork = (cookie) =>
  create(cookie, createWork, "/api/v1/music-works", {
    title: `perf ${exec.vu.idInTest}`,
  });

const createOwnVersion = (cookie) => {
  const { id } = createOwnWork(cookie);
  const listed = http.get(`${baseUrl}/api/v1/music-works/${id}/versions`, {
    headers: { Cookie: cookie },
    tags: { operation: "list-versions" },
  });
  if (listed.status !== 200) fail(`versions answered ${listed.status}`);
  return listed.json("items")[0];
};

// Resolves to the record after the change, or to `own` when the server refused the change.
const changed = (cookie, operation, path, own, change) => {
  const response = http.patch(
    `${baseUrl}${path}/${own.id}`,
    JSON.stringify(change),
    {
      headers: {
        "Content-Type": "application/merge-patch+json",
        "If-Match": `"${own.revision}"`,
        Cookie: cookie,
      },
      tags: { operation: operation.name },
    },
  );
  return response.status === 200 ? response.json() : own;
};

export function updateOwnWork({ cookie }) {
  ownWork ??= createOwnWork(cookie);
  ownWork = changed(cookie, update, "/api/v1/music-works", ownWork, {
    title: `perf ${exec.scenario.iterationInTest}`,
    subtitle: "perf subtitle",
    year: 1779,
    background,
    interpretation: background,
  });
}

export function updateOwnVersion({ cookie }) {
  ownVersion ??= createOwnVersion(cookie);
  ownVersion = changed(cookie, updateVersion, "/api/v1/versions", ownVersion, {
    kind: "arrangement",
    language: "zh-Hant",
    key: "Eb",
    time_signature: "3/4",
    bpm: 60 + (exec.scenario.iterationInTest % 60),
    copyright: background,
    lyrics: [{ kind: "verse", label: "V1", text: background }],
  });
}

const lyrics = [{ kind: "verse", label: "V1", text: background }];

// Creates a work and a second version with all their text, then deletes both.
export function createAndDelete({ cookie }) {
  const work = create(cookie, createWork, "/api/v1/music-works", {
    title: `perf new ${exec.scenario.iterationInTest}`,
    background,
    interpretation: background,
    version: { lyrics },
  });
  const path = `/api/v1/music-works/${work.id}`;
  const version = create(cookie, createVersion, `${path}/versions`, { lyrics });
  for (const [{ name }, url] of [
    [deleteVersion, `/api/v1/versions/${version.id}`],
    [deleteWork, path],
  ])
    http.del(`${baseUrl}${url}`, null, {
      headers: { Cookie: cookie },
      tags: { operation: name },
    });
}

let ownLinks = null;

const createOwnLinks = (cookie) => {
  const { id } = createOwnWork(cookie);
  return {
    path: `/api/v1/music-works/${id}`,
    bodies: [
      ["themes", { name: `perf theme ${exec.vu.idInTest}` }],
      ["scripture-references", perfReference],
      ["related-works", { music_work_id: createOwnWork(cookie).id }],
    ],
    next: 0,
    added: null,
  };
};

// Adds a link and removes it in the next iteration of the VU, for each of the three kinds in turn.
export function changeOwnLinks({ cookie }) {
  ownLinks ??= createOwnLinks(cookie);
  const { path, bodies, next, added } = ownLinks;
  const [kind, body] = bodies[next];
  const params = {
    headers: { ...json.headers, Cookie: cookie },
    tags: { operation: changeLinks.name },
  };
  const url = `${baseUrl}${path}/${kind}`;
  if (added === null) {
    const response = http.post(url, JSON.stringify(body), params);
    if (response.status < 300) ownLinks.added = response.json("id");
    return;
  }
  http.del(`${url}/${added}`, null, params);
  ownLinks.added = null;
  ownLinks.next = (next + 1) % bodies.length;
}

let ownPerson = null;

export function updateOwnPerson({ cookie }) {
  ownPerson ??= createPerson(cookie, `perf ${exec.vu.idInTest}`);
  ownPerson = changed(cookie, updatePerson, "/api/v1/people", ownPerson, {
    name: `perf ${exec.scenario.iterationInTest}`,
  });
}

// Each iteration credits a new person, because a credit that exists changes nothing.
export function creditOwnPerson({ cookie }) {
  ownWork ??= createOwnWork(cookie);
  const person = createPerson(cookie, `perf ${exec.scenario.iterationInTest}`);
  credit(cookie, ownWork, person, addCredit.name);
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
