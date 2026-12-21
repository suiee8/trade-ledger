// Read-only checks. Never follow an OAuth redirect or print tokens and cookies.
import assert from "node:assert/strict";

const target = process.argv[2];
assert(target, "Supply the deployment origin as the first argument");
const { origin, protocol, hostname } = new URL(target);
assert(target === origin || target === origin + "/", "Use an origin without a path or credentials");
assert(protocol === "https:" || hostname === "127.0.0.1", "Use HTTPS outside local tests");

async function get(path, expected = 200) {
  const response = await fetch(origin + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, expected, path + " returned " + response.status);
  if (path.startsWith("/api/"))
    assert.match(response.headers.get("cache-control") ?? "", /no-store/i);
  return response;
}

const home = await get("/");
assert.match(home.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
assert.equal(home.headers.get("x-content-type-options"), "nosniff");
assert.equal(home.headers.get("referrer-policy"), "no-referrer");
assert.match(await home.text(), /Sample performance/);
assert.match(await (await get("/privacy.html")).text(), /Optional Google sign-in/);
assert.match(await (await get("/licenses.txt")).text(), /@fontsource-variable\/dm-sans/);
await get("/api/review", 405);
const status = await (await get("/api/auth/status")).json();
assert.equal(status.signed, false);
assert.equal(typeof status.enabled, "boolean");
if (status.enabled) {
  const login = await get("/api/auth/login", 303);
  const destination = new URL(login.headers.get("location"));
  assert.equal(destination.origin, "https://accounts.google.com");
  assert.equal(destination.searchParams.get("redirect_uri"), origin + "/api/auth/callback");
  assert.equal(destination.searchParams.get("code_challenge_method"), "S256");
  console.log("Google redirect verified. Complete the account and sign-out test separately.");
} else {
  assert(!process.argv.includes("--require-google"), "Google sign-in is unavailable on this origin");
  console.log("Guest mode only. Google sign-in is disabled on this origin.");
}
console.log("Site, policy, notices, headers and API routes passed.");
