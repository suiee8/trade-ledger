import { test } from "node:test";
import assert from "node:assert/strict";
import review from "../api/review.mjs";
const request = {
  method: "POST",
  headers: {
    origin: "https://journal.test",
    "content-type": "application/json",
    host: "journal.test",
    authorization: "Bearer test-token-only",
  },
  body: { model: "glm-4.7-flash", stats: Array(33).fill(0) },
};
async function run(changes = {}) {
  const res = {
    setHeader(k, v) {
      if (k === "Cache-Control") assert.equal(v, "no-store");
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(value) {
      this.value = value;
    },
  };
  await review({ ...request, ...changes }, res);
  return res;
}
test("Only same-origin reviews with an approved model and numeric summaries reach the provider", async (t) => {
  const calls = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content: "Review" } }] }),
  );
  for (const changes of [
    { headers: { ...request.headers, origin: "https://other.test" } },
    { body: { ...request.body, rows: [] } },
    { body: { ...request.body, stats: [2, ...Array(32).fill(0)] } },
    { body: { ...request.body, model: "other" } },
    { body: { ...request.body, stats: ["account", ...Array(32).fill(0)] } },
  ])
    assert.equal((await run(changes)).code, 400);
  assert.equal(calls.mock.callCount(), 0);
  const res = await run();
  assert.equal(res.code, 200);
  assert.deepEqual(res.value, { text: "Review" });
  const [url, options] = calls.mock.calls[0].arguments;
  assert.equal(url, "https://api.z.ai/api/paas/v4/chat/completions");
  assert.equal(options.redirect, "error");
  assert(!options.body.includes("test-token-only"));
});
test("Provider errors never echo credentials or diagnostics", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("sensitive details", { status: 401 }),
  );
  const res = await run();
  assert.equal(res.code, 401);
  assert.deepEqual(res.value, {});
});

test("Reject unsupported or oversized requests before accessing the body", async () => {
  for (const [method, headers, code] of [
    ["GET", {}, 405],
    ["POST", { "content-type": "text/plain" }, 415],
    ["POST", { "content-length": "4096" }, 413],
  ]) {
    const res = {
      setHeader() {},
      status(value) { assert.equal(value, code); return this; },
      json(value) { assert.deepEqual(value, {}); },
    };
    await review({
      method, headers: { ...request.headers, ...headers },
      get body() { assert.fail("Unexpected body read"); },
    }, res);
  }
});
