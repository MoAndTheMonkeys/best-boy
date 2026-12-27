import { createHash, randomBytes, randomInt } from "node:crypto";
import * as oidc from "openid-client";
import type { Sql } from "postgres";
import type { Actor } from "./domain.ts";

export type Principal = Actor & { authenticated: number };
export type Session = Principal & { csrf: string; key: string };
const token = () => randomBytes(32).toString("base64url");
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const now = () => Math.floor(Date.now() / 1000);
const label = (value: unknown, other: string) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 120) : other);

export function verifiedPrincipal({ sub, name, email, preferred_username: username, auth_time: signedIn, iat: issued }: Record<string, unknown>): Principal {
  const at = signedIn ?? issued;
  if (typeof sub !== "string" || !sub.trim() || sub.length > 255 || typeof at !== "number") throw new Error("Invalid sign-in");
  const account = label(email ?? username, "No address given");
  return { id: sub, name: label(name, account), account, authenticated: Math.min(Math.floor(at), now()) };
}

const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code = () => Array.from({ length: 12 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
const plainCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function sessions(db: Sql) {
  return {
    async issue(p: Principal, previous: string) {
      const secret = token();
      await db.begin(async (sql) => {
        await sql`delete from auth_sessions where key=${digest(previous)} or expires<=now()`;
        await sql`insert into auth_sessions(key,actor,name,account,csrf,authenticated) values(${digest(secret)},${p.id},${p.name},${p.account},${token()},${p.authenticated})`;
      });
      return secret;
    },
    async current(secret: string): Promise<Session | undefined> {
      if (!secret) return;
      const [row] = await db<
        Session[]
      >`select key,actor as id,name,account,csrf,authenticated::int from auth_sessions where key=${digest(secret)} and expires>now()`;
      return row;
    },
    async logout(session: Session) {
      await db`delete from auth_sessions where key=${session.key}`;
    },
    async deviceCode(p: Actor) {
      const secret = code();
      await db`delete from auth_devices where expires<=now() or (code and actor=${p.id})`;
      await db`insert into auth_devices(key,actor,name,account,code,expires) values(${digest(secret)},${p.id},${p.name},${p.account},true,now()+interval '10 minutes')`;
      return secret.match(/.{4}/g)!.join("-");
    },
    async pair(typed: string) {
      const secret = token();
      const [row] = await db`with used as (delete from auth_devices where key=${digest(plainCode(typed))} and code and expires>now() returning *)
        insert into auth_devices(key,actor,name,account,code,expires) select ${digest(secret)},actor,name,account,false,now()+interval '180 days' from used returning name`;
      return row && { token: secret, name: row.name as string };
    },
    async device(secret: string): Promise<Actor | undefined> {
      const [row] = await db<Actor[]>`select actor as id,'' as name,'' as account from auth_devices where key=${digest(secret)} and not code and expires>now()`;
      return row;
    },
    async forgetDevices(actor: string) {
      await db`delete from auth_devices where actor=${actor}`;
      await db`delete from auth_devices where actor=${actor}`;
    },
  };
}

export interface Provider {
  issuer: string;
  clientId: string;
  secret: string;
}

const GOOGLE = "https://accounts.google.com";

export function provider(db: Sql, origin: string, { issuer, clientId, secret }: Provider, transport?: oidc.CustomFetch) {
  if (!URL.canParse(issuer) || new URL(issuer).protocol !== "https:" || !clientId || !secret) throw new Error("Set OIDC_ISSUER to an https address, with OIDC_CLIENT_ID and OIDC_CLIENT_SECRET");
  const fresh = new URL(issuer).origin === GOOGLE ? "select_account" : "login";
  let configuration: Promise<oidc.Configuration> | undefined;
  function config() {
    configuration ??= oidc
      .discovery(
        new URL(issuer),
        clientId,
        { client_secret: secret, id_token_signed_response_alg: "RS256" },
        oidc.ClientSecretPost(secret),
        { execute: [oidc.enableNonRepudiationChecks], [oidc.customFetch]: transport },
      )
      .catch((e) => {
        configuration = undefined;
        throw e;
      });
    return configuration;
  }
  return {
    async start(again: boolean) {
      const cookie = token();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const verifier = oidc.randomPKCECodeVerifier();
      const url = oidc.buildAuthorizationUrl(await config(), {
        redirect_uri: origin + "/api/callback",
        scope: "openid profile email",
        state,
        nonce,
        ...(again && { prompt: fresh }),
        code_challenge_method: "S256",
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      });
      await db`delete from auth_flows where expires<=now()`;
      await db`insert into auth_flows(key,verifier,nonce,state) values(${digest(cookie)},${verifier},${nonce},${state})`;
      return { cookie, url };
    },
    async finish(cookie: string, url: URL) {
      const [flow] = await db`delete from auth_flows where key=${digest(cookie)} and expires>now() returning *`;
      if (!flow || url.origin !== origin || url.pathname !== "/api/callback") throw new Error("Invalid sign-in");
      const response = await oidc.authorizationCodeGrant(await config(), url, {
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        pkceCodeVerifier: flow.verifier,
      });
      return verifiedPrincipal(response.claims() ?? {});
    },
  };
}
