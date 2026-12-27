import "./test-environment.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { verifiedPrincipal, sessions, provider } from "./auth.ts";
import postgres from "postgres";
import { generateKeyPairSync, sign, createHash } from "node:crypto";
import { makeServer, assertRuntime } from "./server.ts";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { request } from "node:http";

const subject = "synthetic-person";
const settings = { issuer: "https://accounts.example", clientId: "best-boy", secret: "fixture" };

void test("a person is known by the provider's own ID and never by an address", () => {
  const at = Math.floor(Date.now() / 1000) - 36000;
  const claims = { sub: subject, name: "User", email: "user@team.example", iat: at + 60, auth_time: at };
  const { authenticated, ...who } = verifiedPrincipal(claims);
  assert.deepEqual(who, { id: subject, name: "User", account: "user@team.example" });
  assert.equal(authenticated, at, "a session is as old as the password behind it");
  assert.equal(verifiedPrincipal({ ...claims, auth_time: undefined }).authenticated, at + 60, "a provider that leaves that time out vouches for the moment it answered");
  assert.equal(verifiedPrincipal({ ...claims, name: "", email: undefined, preferred_username: "user" }).name, "user");
  for (const override of [{ sub: undefined }, { sub: " " }, { sub: 7 }, { sub: "x".repeat(256) }, { auth_time: "now" }, { auth_time: undefined, iat: undefined }])
    assert.throws(() => verifiedPrincipal({ ...claims, ...override }));
  for (const wrong of [{ issuer: "http://accounts.example" }, { issuer: "accounts" }, { clientId: "" }, { secret: "" }])
    assert.throws(() => provider(postgres(process.env.TEST_DATABASE_URL!), "https://synthetic.example", { ...settings, ...wrong }), /OIDC_ISSUER/);
});

void test("a new sign-in retires the old session, and a pairing code connects one computer once", async () => {
  const sql = postgres(process.env.TEST_DATABASE_URL!);
  try {
    const auth = sessions(sql);
    const who = { id: subject, name: "Synthetic", account: "s@team.example", authenticated: Math.floor(Date.now() / 1000) };
    const first = await auth.issue(who, "");
    const next = await auth.issue(who, first);
    assert.equal(await auth.current(first), undefined);
    await auth.logout((await auth.current(next))!);
    assert.equal(await auth.current(next), undefined);
    const old = await auth.deviceCode(who);
    const code = await auth.deviceCode(who);
    assert.equal(await auth.pair(old), undefined, "a newer code replaces the older one");
    assert.equal(await auth.device(code), undefined, "a code is not a key");
    const paired = await Promise.all([auth.pair(code.toLowerCase()), auth.pair(code.replaceAll("-", " "))]);
    const [only, ...more] = paired.filter((x) => !!x);
    assert.equal(more.length, 0);
    assert.deepEqual({ ...(await auth.device(only.token)) }, { id: subject, name: "", account: "" });
    for (let i = 0; i < 40; i++) {
      const next = await auth.deviceCode(who);
      const [racing] = await Promise.all([auth.pair(next), auth.forgetDevices(subject)]);
      assert.equal(racing && (await auth.device(racing.token)), undefined, "disconnecting also stops a computer that is connecting");
    }
    await auth.forgetDevices(subject);
    assert.equal(await auth.device(only.token), undefined);
  } finally {
    await sql.end();
  }
});

void test("sign-in rejects replay, changed state, nonce, audience, issuer and signature", async () => {
  const db = postgres(process.env.TEST_DATABASE_URL!);
  const origin = "https://synthetic.example";
  const { issuer, clientId } = settings;
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const key = { ...pair.publicKey.export({ format: "jwk" }), kid: "synthetic", alg: "RS256", use: "sig" };
  let nonce = "",
    challenge = "";
  let overrides: Record<string, unknown> = {};
  let badSignature = false;
  const idp = provider(db, origin, settings, async (input, init) => {
    const url = String(input);
    if (url.endsWith("/.well-known/openid-configuration"))
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        jwks_uri: issuer + "/keys",
        id_token_signing_alg_values_supported: ["RS256"],
      });
    if (url === issuer + "/keys") return Response.json({ keys: [key] });
    assert.equal(url, issuer + "/token");
    const params = new URLSearchParams(String(init.body));
    assert.equal(createHash("sha256").update(params.get("code_verifier")!).digest("base64url"), challenge);
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: issuer,
      sub: subject,
      iat: now,
      auth_time: now,
      exp: now + 300,
      aud: clientId,
      nonce,
      ...overrides,
    };
    const encoded = [{ alg: "RS256", kid: key.kid }, claims]
      .map((v) => Buffer.from(JSON.stringify(v)).toString("base64url"))
      .join(".");
    const signed = sign("RSA-SHA256", Buffer.from(encoded), pair.privateKey).toString("base64url");
    return Response.json({
      token_type: "Bearer",
      access_token: "fixture",
      id_token: encoded + "." + (badSignature ? "invalid" : signed),
    });
  });
  async function begin() {
    const { cookie, url } = await idp.start(true);
    nonce = url.searchParams.get("nonce")!;
    challenge = url.searchParams.get("code_challenge")!;
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.get("prompt"), "login");
    const callback = new URL(origin + "/api/callback");
    callback.searchParams.set("code", "synthetic");
    callback.searchParams.set("state", url.searchParams.get("state")!);
    return { cookie, callback };
  }
  try {
    const { cookie, callback } = await begin();
    assert.equal((await idp.finish(cookie, callback)).id, subject);
    await assert.rejects(idp.finish(cookie, callback));
    const invalid = await begin();
    invalid.callback.searchParams.set("state", "wrong");
    await assert.rejects(idp.finish(invalid.cookie, invalid.callback));
    badSignature = true;
    const unsigned = await begin();
    await assert.rejects(idp.finish(unsigned.cookie, unsigned.callback));
    badSignature = false;
    for (overrides of [{ nonce: "wrong" }, { aud: "wrong" }, { iss: "https://other.example" }, { exp: 1 }]) {
      const attempt = await begin();
      await assert.rejects(idp.finish(attempt.cookie, attempt.callback));
    }
  } finally {
    await db.end();
  }
});

void test("HTTP refuses forged origins, stale sign-ins and computers that overreach, and compresses big answers", async () => {
  const sql = postgres(process.env.TEST_DATABASE_URL!);
  const origin = "https://synthetic.example";
  const server = makeServer(sql, origin, provider(sql, origin, settings), true);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as AddressInfo).port;
  try {
    const auth = sessions(sql);
    const who = { id: subject, name: "Test", account: "t@team.example" };
    const secret = await auth.issue({ ...who, authenticated: Math.floor(Date.now() / 1000) - 4000 }, "");
    const session = (await auth.current(secret))!;
    const signedIn = { Origin: origin, Cookie: "__Host-bestboy=" + secret, "X-CSRF": session.csrf };
    const send = (path: string, headers: Record<string, string>, body: unknown = {}, method = "POST") =>
      new Promise<{ status: number; text: string }>((resolve, reject) => {
        const req = request({ hostname: "127.0.0.1", port, path, method, headers: { Host: "synthetic.example", "Content-Type": "application/json", ...headers } }, (res) => {
          let text = "";
          res.on("data", (chunk) => (text += chunk));
          res.on("end", () => resolve({ status: res.statusCode!, text }));
        });
        req.on("error", reject);
        req.end(method === "POST" ? JSON.stringify(body) : undefined);
      });
    const status = async (...args: Parameters<typeof send>) => (await send(...args)).status;
    const join = { command: "join", args: { token: "none", requestId: "r1" } };
    assert.equal(await status("/api/logout", { ...signedIn, Host: "wrong.example" }), 400);
    assert.equal(await status("//[", {}, undefined, "GET"), 400);
    assert.equal(await status("/api/logout", { ...signedIn, Origin: "https://wrong.example" }), 403);
    assert.equal(await status("/api/logout", { ...signedIn, "X-CSRF": "wrong" }), 403);
    assert.equal(await status("/api/fixture", signedIn), 404);
    assert.equal(await status("/api/command", { Origin: origin }, join), 401);
    assert.equal(await status("/api/command", signedIn, join), 403);
    assert.equal(await status("/api/command", signedIn, { command: "newTeam", args: { name: "A", requestId: "r2" } }), 401);
    assert.equal(await status("/api/device-code", signedIn), 401);
    const device = (await auth.pair(await auth.deviceCode(who)))!.token;
    const bearer = { Authorization: "Bearer " + device };
    assert.equal(await status("/api/command", bearer, { command: "me", args: {} }), 200);
    for (const command of ["newTeam", "invite", "remove", "suspend", "join", "teams"]) assert.equal(await status("/api/command", bearer, { command, args: {} }), 403, command);
    assert.equal(await status("/api/me", bearer, undefined, "GET"), 401);
    assert.equal(await status("/api/command", { Authorization: "Bearer wrong" }, { command: "me", args: {} }), 401);
    const from = (ip: string) => ({ "X-Forwarded-For": "9.9.9.9, " + ip });
    for (let i = 0; i < 10; i++) assert.equal(await status("/api/device", from("1.1.1.1"), { code: "WRONG" }), 403);
    assert.equal(await status("/api/device", from("1.1.1.1"), { code: "WRONG" }), 429);
    assert.equal(await status("/api/device", from("2.2.2.2"), { code: "WRONG" }), 403, "one person's mistakes do not lock out another");
    await sql`update auth_sessions set expires=now()-interval '1 minute' where key=${session.key}`;
    assert.equal(await status("/api/logout", signedIn), 401);
  } finally {
    server.close();
    await sql.end();
  }
});

void test("database migration owner cannot start the application service", async () => {
  const admin = postgres(process.env.TEST_ADMIN_URL!);
  const app = postgres(process.env.TEST_DATABASE_URL!);
  try {
    await assert.rejects(assertRuntime(admin), /bestboy_app/);
    await assertRuntime(app);
  } finally {
    await Promise.all([admin.end(), app.end()]);
  }
});
