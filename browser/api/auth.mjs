import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
const session = "__Host-ledger-session",
  flow = "__Host-ledger-flow";
const cookie = (name, value, age) =>
  name +
  "=" +
  value +
  "; Path=/; Max-Age=" +
  age +
  "; HttpOnly; Secure; SameSite=Lax";
const random = () => randomBytes(32).toString("base64url");
export default async function auth(req, res) {
  const {
    GOOGLE_CLIENT_ID: id,
    GOOGLE_CLIENT_SECRET: secret,
    SESSION_SECRET: key,
    AUTH_ORIGIN: origin,
  } = process.env;
  const enabled = !!(
    id &&
    secret &&
    key?.length >= 32 &&
    origin === "https://" + req.headers.host
  );
  const url = new URL(req.url, "https://invalid.local");
  const action =
    url.pathname === "/api/auth"
      ? url.searchParams.get("action")
      : url.pathname.split("/").pop();
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  const get = (name) =>
    (req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(name + "="))
      ?.slice(name.length + 1) || "";
  const mac = (value) =>
    createHmac("sha256", key).update(value).digest("base64url");
  const pack = (type, value) => value + "." + mac(type + ":" + value);
  const unpack = (type) => {
    const token = get(type);
    const value = token.slice(0, token.lastIndexOf("."));
    const expected = pack(type, value);
    if (
      !token ||
      Buffer.byteLength(token) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
    )
      return "";
    return Number(value.split(".")[0]) > Date.now() ? value : "";
  };
  const redirect = (to) => {
    res.writeHead(303, { Location: to });
    res.end();
  };
  if (action === "status" && req.method === "GET") {
    const value = enabled ? unpack(session) : "";
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(JSON.stringify({
      enabled,
      signed: !!value,
      expiresAt: value ? Number(value.split(".")[0]) : null,
    }));
  }
  if (!enabled) {
    res.statusCode = 404;
    return res.end();
  }
  if (
    action === "logout" &&
    req.method === "POST" &&
    req.headers.origin === origin
  ) {
    res.setHeader("Set-Cookie", [cookie(session, "", 0), cookie(flow, "", 0)]);
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end();
  }
  const callback = origin + "/api/auth/callback";
  if (action === "login") {
    const state = random(),
      verifier = random();
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    res.setHeader(
      "Set-Cookie",
      cookie(
        flow,
        pack(flow, [Date.now() + 300000, state, verifier].join(".")),
        300,
      ),
    );
    return redirect(
      "https://accounts.google.com/o/oauth2/v2/auth?" +
        new URLSearchParams({
          client_id: id,
          redirect_uri: callback,
          response_type: "code",
          scope: "openid email",
          state,
          code_challenge: challenge,
          code_challenge_method: "S256",
        }),
    );
  }
  if (action !== "callback") {
    res.statusCode = 404;
    return res.end();
  }
  const [, state, verifier] = unpack(flow).split(".");
  res.setHeader("Set-Cookie", cookie(flow, "", 0));
  const code = url.searchParams.get("code");
  if (!state || state !== url.searchParams.get("state") || !code)
    return redirect("/?signin=failed");
  try {
    const token = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
      body: new URLSearchParams({
        client_id: id,
        client_secret: secret,
        redirect_uri: callback,
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
      }),
    });
    if (!token.ok) throw Error();
    const { access_token } = await token.json();
    if (!access_token) throw Error();
    const info = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        signal: AbortSignal.timeout(9000),
        redirect: "error",
        headers: { Authorization: "Bearer " + access_token },
      },
    );
    if (!info.ok) throw Error();
    const profile = await info.json();
    if (!profile.sub || profile.email_verified !== true) throw Error();
    res.setHeader("Set-Cookie", [
      cookie(flow, "", 0),
      cookie(
        session,
        pack(session, Date.now() + 1800000 + "." + mac("user:" + profile.sub)),
        1800,
      ),
    ]);
    return redirect("/");
  } catch {
    return redirect("/?signin=failed");
  }
}
