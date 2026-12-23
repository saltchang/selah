// A mock of Google's OpenID Connect provider for the E2E tests. The authorization page asks for the email of the
// account, its Google Workspace domain (`hd`), and for a change that makes the ID token invalid. Run it with `node e2e/oidc-mock.ts`.
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
  type KeyObject,
} from "node:crypto";
import { on } from "node:events";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

const env = (name: string, fallback: string): string =>
  process.env[name] ?? fallback;

const port = Number(env("OIDC_MOCK_PORT", "18090"));
// selah fetches the discovery document, the token and the keys from the issuer.
const issuer = env("OIDC_MOCK_ISSUER", `http://127.0.0.1:${port}`);
// The browser opens the authorization page at this URL.
const browserUrl = env("OIDC_MOCK_BROWSER_URL", issuer);
const clientId = env("OIDC_MOCK_CLIENT_ID", "selah-e2e");
const clientSecret = env("OIDC_MOCK_CLIENT_SECRET", "selah-e2e-secret");

const tampers = ["none", "signature", "issuer", "audience", "nonce"] as const;
type Tamper = (typeof tampers)[number];

interface Grant {
  readonly email: string;
  readonly hostedDomain: string;
  readonly tamper: Tamper;
  readonly nonce: string;
  readonly challenge: string;
  readonly redirectUri: string;
}

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const otherKeys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
}).privateKey;
const grants = new Map<string, Grant>();

const base64url = (value: string): string =>
  Buffer.from(value).toString("base64url");

const idToken = (grant: Grant): string => {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: grant.tamper === "issuer" ? "https://accounts.google.test" : issuer,
    aud: grant.tamper === "audience" ? "another-client" : clientId,
    sub: `subject-${grant.email}`,
    email: grant.email,
    name: `Google ${grant.email}`,
    email_verified: true,
    ...(grant.hostedDomain === "" ? {} : { hd: grant.hostedDomain }),
    nonce: grant.tamper === "nonce" ? "another-nonce" : grant.nonce,
    iat: now,
    exp: now + 300,
  };
  const header = { alg: "RS256", kid: "mock", typ: "JWT" };
  const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  const key: KeyObject = grant.tamper === "signature" ? otherKeys : keys;
  return `${input}.${sign("sha256", Buffer.from(input), key).toString("base64url")}`;
};

const escape = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (character) => `&#${String(character.codePointAt(0))};`,
  );

const authorizationPage = (query: Readonly<URLSearchParams>): string => {
  const hidden = ["redirect_uri", "state", "nonce", "code_challenge"]
    .map(
      (name) =>
        `<input type="hidden" name="${name}" value="${escape(query.get(name) ?? "")}">`,
    )
    .join("");
  const options = tampers
    .map((tamper) => `<option>${tamper}</option>`)
    .join("");
  return `<!doctype html><html lang="en"><title>Mock Google</title><main><h1>Mock Google</h1>
<form method="post" action="/authorize">${hidden}
<p><label for="email">Google email</label> <input id="email" name="email" type="email" required></p>
<p><label for="hd">Workspace domain</label> <input id="hd" name="hd"></p>
<p><label for="tamper">ID token change</label> <select id="tamper" name="tamper">${options}</select></p>
<button type="submit">Continue</button></form></main></html>`;
};

interface Answer {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

const json = (status: number, value: unknown): Answer => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});

const discovery = {
  issuer,
  authorization_endpoint: `${browserUrl}/authorize`,
  token_endpoint: `${issuer}/token`,
  jwks_uri: `${issuer}/jwks`,
};

const jwks = { keys: [{ ...keys.export({ format: "jwk" }), kid: "mock" }] };

const grant = (form: Readonly<URLSearchParams>): string => {
  const code = randomBytes(16).toString("hex");
  const tamper = form.get("tamper");
  grants.set(code, {
    email: form.get("email") ?? "",
    hostedDomain: form.get("hd") ?? "",
    tamper: tampers.find((known) => known === tamper) ?? "none",
    nonce: form.get("nonce") ?? "",
    challenge: form.get("code_challenge") ?? "",
    redirectUri: form.get("redirect_uri") ?? "",
  });
  const redirect = new URL(form.get("redirect_uri") ?? "");
  redirect.searchParams.set("code", code);
  redirect.searchParams.set("state", form.get("state") ?? "");
  return redirect.href;
};

/** Redeems a code once, when the client, the redirect URI and the PKCE verifier match the grant. */
const redeem = (form: Readonly<URLSearchParams>): string | null => {
  const code = form.get("code") ?? "";
  const found = grants.get(code);
  grants.delete(code);
  const challenge = createHash("sha256")
    .update(form.get("code_verifier") ?? "")
    .digest("base64url");
  const valid =
    found !== undefined &&
    form.get("grant_type") === "authorization_code" &&
    form.get("client_id") === clientId &&
    form.get("client_secret") === clientSecret &&
    form.get("redirect_uri") === found.redirectUri &&
    challenge === found.challenge;
  return valid ? idToken(found) : null;
};

const answer = (
  method: string,
  path: string,
  query: Readonly<URLSearchParams>,
  form: Readonly<URLSearchParams>,
): Answer => {
  const route = `${method} ${path}`;
  if (route === "GET /.well-known/openid-configuration")
    return json(200, discovery);
  if (route === "GET /jwks") return json(200, jwks);
  if (route === "GET /authorize")
    return {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: authorizationPage(query),
    };
  if (route === "POST /authorize")
    return { status: 303, headers: { location: grant(form) }, body: "" };
  if (route !== "POST /token") return json(404, { error: "not_found" });
  const token = redeem(form);
  return token === null
    ? json(400, { error: "invalid_grant" })
    : json(200, { id_token: token, token_type: "Bearer" });
};

const server = createServer().listen(port, () => {
  console.log(`mock OpenID Connect provider at ${issuer}`);
});
// The mock answers one request at a time, which is enough for one browser.
for await (const [request, response] of on(server, "request") as AsyncIterable<
  [IncomingMessage, ServerResponse]
>) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk as Buffer));
  const form = new URLSearchParams(Buffer.concat(chunks).toString());
  const url = new URL(request.url ?? "/", browserUrl);
  const { status, headers, body } = answer(
    request.method ?? "",
    url.pathname,
    url.searchParams,
    form,
  );
  response.writeHead(status, headers).end(body);
}
