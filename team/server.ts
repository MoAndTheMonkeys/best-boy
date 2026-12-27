import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { pathToFileURL } from "node:url";
import postgres, { type Sql } from "postgres";
import { provider, sessions, type Principal } from "./auth.ts";
import { type Actor, MANAGES, execute, isRead } from "./domain.ts";

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};
const compress = promisify(gzip);
const BODY_BYTES = 262144;
const RECENT_SECONDS = 3600;
const SESSION_SECONDS = 43200;
const AGAIN = "Sign in again to continue";
const FOR_DEVICES = new Set(["me", "snapshot", "seenAs", "share", "takeBack", "addNote", "editCard"]);
function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
}
function fail(res: ServerResponse, status: number, error: string) {
  json(res, status, { error });
}
function cookie(req: IncomingMessage, key: string) {
  const value = req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(key + "="));
  return value?.slice(key.length + 1) ?? "";
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
async function body(req: IncomingMessage) {
  const parts: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > BODY_BYTES) throw new Error("Bad request");
    parts.push(chunk);
  }
  const value: unknown = JSON.parse(Buffer.concat(parts).toString("utf8"));
  if (!object(value)) throw new Error("Bad request");
  return value;
}
type Login = ReturnType<typeof provider> | { fixture: (args: Record<string, unknown>) => Principal };

export function makeServer(db: Sql, origin: string, login: Login, proxied = false) {
  const fixture = "fixture" in login;
  const site = new URL(origin);
  if (
    site.origin !== origin ||
    (fixture ? site.hostname !== "127.0.0.1" || site.protocol !== "http:" : site.protocol !== "https:")
  )
    throw new Error("Invalid PUBLIC_ORIGIN");
  const auth = sessions(db);
  const sessionName = fixture ? "fixture-session" : "__Host-bestboy";
  const flowName = "__Host-bestboy-login";
  const set = (name: string, value: string, seconds: number) =>
    name + "=" + value + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + seconds + (fixture ? "" : "; Secure");
  const counts = new Map<string, number>();
  let minute = 0;
  function allowed(key: string, limit: number) {
    const bucket = Math.floor(Date.now() / 60000);
    if (bucket !== minute) {
      counts.clear();
      minute = bucket;
    }
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n <= limit;
  }
  const clientOf = (req: IncomingMessage) =>
    (proxied && String(req.headers["x-forwarded-for"] ?? "").split(",").pop()?.trim()) || req.socket.remoteAddress;
  async function answer(req: IncomingMessage, res: ServerResponse, value: unknown) {
    const text = JSON.stringify(value);
    if (text.length < 1400 || !/\bgzip\b/.test(String(req.headers["accept-encoding"]))) return json(res, 200, value);
    const packed = await compress(text);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip", Vary: "Accept-Encoding" });
    res.end(packed);
  }
  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (!fixture) res.setHeader("Strict-Transport-Security", "max-age=31536000");
    if (req.headers.host !== site.host || !req.url?.startsWith("/") || !URL.canParse(req.url, origin)) return fail(res, 400, "Invalid host");
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return fail(res, 400, "Invalid origin");
    const path = url.pathname;
    const get = req.method === "GET";
    if (get && path === "/healthz") {
      await db`select 1`;
      return json(res, 200, { ok: true });
    }
    if (!path.startsWith("/api/")) {
      const file = path === "/" ? "/index.html" : path;
      const mime = types[extname(file)];
      if (!get || !mime || !/^\/(assets\/)?[a-zA-Z0-9._-]+$/.test(file)) return fail(res, 404, "Not found");
      const data = await readFile(resolve(import.meta.dirname, "web/dist", file.slice(1))).catch(() => null);
      if (!data) return fail(res, 404, "Not found");
      res.writeHead(200, { "Content-Type": mime });
      return res.end(data);
    }
    const previous = cookie(req, sessionName);
    if (!fixture && (path === "/api/login" || path === "/api/callback") && get) {
      if (!allowed("login:" + clientOf(req), 400)) return fail(res, 429, "Try later");
      if (path === "/api/login") {
        const flow = await login.start(url.searchParams.get("again") === "1");
        res.writeHead(303, { "Set-Cookie": set(flowName, flow.cookie, 300), Location: flow.url.href });
      } else {
        try {
          const identity = await login.finish(cookie(req, flowName), url);
          const secret = await auth.issue(identity, previous);
          res.writeHead(303, { "Set-Cookie": [set(sessionName, secret, SESSION_SECONDS), set(flowName, "", 0)], Location: "/" });
        } catch {
          return fail(res, 401, "Sign-in failed. Go back and try again.");
        }
      }
      return res.end();
    }
    const typed = !get && req.method === "POST" && req.headers["content-type"]?.split(";")[0] === "application/json";
    if (path === "/api/device" && typed) {
      if (!allowed("pair:" + clientOf(req), 10)) return fail(res, 429, "Try later");
      const { code } = await body(req);
      const paired = typeof code === "string" && (await auth.pair(code));
      return paired ? json(res, 200, paired) : fail(res, 403, "This code is wrong or older than 10 minutes. Make a new one.");
    }
    const bearer = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (bearer && path === "/api/command" && typed) {
      const device = await auth.device(bearer);
      if (!device) return fail(res, 401, "Connect this computer again");
      return command(req, res, device, await body(req), true);
    }
    if (!get && (!typed || req.headers.origin !== origin)) return fail(res, 403, "Forbidden");
    if (fixture && path === "/api/fixture" && !get) {
      const secret = await auth.issue(login.fixture(await body(req)), previous);
      res.setHeader("Set-Cookie", set(sessionName, secret, SESSION_SECONDS));
      return json(res, 200, { ok: true });
    }
    const input = !get && path === "/api/command" ? await body(req) : {};
    const current = await auth.current(previous);
    if (!current) return fail(res, 401, "Sign in to continue");
    if (get && path === "/api/me") {
      const me = await execute(db, current, "me", {});
      return json(res, 200, { ...(me as object), csrf: current.csrf });
    }
    if (get || req.headers["x-csrf"] !== current.csrf) return fail(res, 403, "Forbidden");
    const recent = Date.now() / 1000 - current.authenticated < RECENT_SECONDS;
    if (path === "/api/logout") {
      await auth.logout(current);
      res.setHeader("Set-Cookie", set(sessionName, "", 0));
      return json(res, 200, { ok: true });
    }
    if (path === "/api/device-code") {
      if (!recent) return fail(res, 401, AGAIN);
      await execute(db, current, "me", {});
      return json(res, 200, { code: await auth.deviceCode(current) });
    }
    if (path === "/api/forget-devices") {
      await auth.forgetDevices(current.id);
      return json(res, 200, { ok: true });
    }
    if (path !== "/api/command") return fail(res, 404, "Not found");
    return command(req, res, current, input, recent);
  }
  async function command(req: IncomingMessage, res: ServerResponse, actor: Actor, input: Record<string, unknown>, recent: boolean) {
    const { command: name, args } = input;
    if (typeof name !== "string" || !object(args)) return fail(res, 400, "Invalid command");
    if (req.headers.authorization && !FOR_DEVICES.has(name)) return fail(res, 403, "Forbidden");
    if (!allowed(actor.id, 600) || (!isRead(name) && !allowed("write:" + actor.id, 120))) return fail(res, 429, "Too many changes at once. Try again in a minute.");
    if (MANAGES.has(name) && name !== "join" && !recent) return fail(res, 401, AGAIN);
    return answer(req, res, await execute(db, actor, name, args));
  }
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
    void handle(req, res).catch((error: unknown) => {
      if (res.headersSent) return res.destroy();
      const message = error instanceof Error ? error.message : "";
      if (message === "Forbidden") return fail(res, 403, "You do not have access to do that");
      if (message === "Conflict") return fail(res, 409, "Someone changed this a moment ago. Look again, then repeat it.");
      if (
        error instanceof SyntaxError ||
        ["Bad request", "Invalid input"].includes(message)
      )
        return fail(res, 400, "Invalid input");
      fail(res, 503, "Service unavailable");
    });
  });
}

export async function assertRuntime(db: Sql) {
  const [role] =
    await db`select current_user as name, rolsuper, rolbypassrls, rolcreaterole from pg_roles where rolname=current_user`;
  if (role?.name !== "bestboy_app" || role.rolsuper || role.rolbypassrls || role.rolcreaterole)
    throw new Error("Use a restricted bestboy_app role");
  await db`select key from auth_sessions limit 0`;
}

export async function run(db: Sql, origin: string, login: Login, host: string, proxied = false) {
  await assertRuntime(db);
  const server = makeServer(db, origin, login, proxied);
  server.listen(Number(process.env.PORT || 3000), host, () => console.log("Best Boy listening on " + origin));
  const shutdown = () =>
    server.close(() => {
      void db.end({ timeout: 5 });
    });
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {
    DATABASE_URL,
    PUBLIC_ORIGIN,
    OIDC_ISSUER,
    OIDC_CLIENT_ID,
    OIDC_CLIENT_SECRET,
    HOST,
    BEHIND_PROXY,
  } = process.env;
  if (
    !DATABASE_URL ||
    !PUBLIC_ORIGIN ||
    !OIDC_ISSUER ||
    !OIDC_CLIENT_ID ||
    !OIDC_CLIENT_SECRET
  )
    throw new Error("Set DATABASE_URL, PUBLIC_ORIGIN, OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET");
  const db = postgres(DATABASE_URL, { max: 10, connect_timeout: 5, onnotice: () => {} });
  await run(
    db,
    PUBLIC_ORIGIN,
    provider(db, PUBLIC_ORIGIN, { issuer: OIDC_ISSUER, clientId: OIDC_CLIENT_ID, secret: OIDC_CLIENT_SECRET }),
    HOST || "127.0.0.1",
    BEHIND_PROXY === "1",
  );
}
