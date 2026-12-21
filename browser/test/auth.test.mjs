import test from "node:test";
import assert from "node:assert/strict";
import auth from "../api/auth.mjs";
const host = "ledger.example",
  origin = "https://" + host;
async function call(route, cookie = "", method = "GET", source = origin) {
  const headers = {};
  let body;
  const res = {
    setHeader: (k, v) => (headers[k] = v),
    writeHead: (status, h) => Object.assign(headers, h),
    end: (v) => (body = v),
  };
  await auth(
    {
      url: "/api/auth/" + route,
      method,
      headers: { host, cookie, origin: source },
    },
    res,
  );
  return { ...headers, status: res.statusCode, body };
}
test("PKCE, callback validation, signed session and same-origin logout", async (t) => {
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: "test",
    GOOGLE_CLIENT_SECRET: "test",
    AUTH_ORIGIN: origin,
    SESSION_SECRET: "x".repeat(32),
  });
  const login = await call("login"),
    url = new URL(login.Location),
    cookie = login["Set-Cookie"].split(";")[0];
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    origin + "/api/auth/callback",
  );
  assert.equal(
    (await call("callback?code=abc&state=wrong", cookie)).Location,
    "/?signin=failed",
  );
  t.mock.method(globalThis, "fetch", async (url) =>
    Response.json(
      url.endsWith("/token")
        ? { access_token: "sample" }
        : { sub: "123", email_verified: true },
    ),
  );
  const result = await call(
    "callback?code=abc&state=" + url.searchParams.get("state"),
    cookie,
  );
  assert.equal(result.Location, "/");
  const session = result["Set-Cookie"][1].split(";")[0];
  const status = await call("status", session);
  assert.equal(status["Cache-Control"], "no-store");
  assert.match(status["Content-Type"], /^application\/json/);
  const payload = JSON.parse(status.body);
  assert.equal(payload.signed, true);
  assert.ok(payload.expiresAt > Date.now());
  assert.equal(
    JSON.parse((await call("status", session + "x")).body).signed,
    false,
  );
  t.mock.method(Date, "now", () => payload.expiresAt + 1);
  assert.equal(JSON.parse((await call("status", session)).body).signed, false);
  assert.equal(
    (await call("logout", session, "POST", "https://foreign.example")).status,
    405,
  );
  assert.equal((await call("logout", session, "POST")).status, 204);
});

test("A different deployment host stays in guest mode", async () => {
  process.env.AUTH_ORIGIN = "https://other.example";
  const status = await call("status");
  assert.deepEqual(JSON.parse(status.body), { enabled: false, signed: false, expiresAt: null });
  assert.equal((await call("login")).status, 404);
});
