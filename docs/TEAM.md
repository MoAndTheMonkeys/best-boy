# Running a team server

The team edition lets people share single cards. Each person's own board stays on their computer; the server holds only the cards somebody shared. This page is for the person who runs the server. [The interface](../team/contract.md) lists every command and who may use it.

One Node 24 process and one PostgreSQL 16 or 17 database serve one organisation. It works with any OpenID Connect provider: Google, Microsoft Entra, Okta, Keycloak and others.

## Check it

With PostgreSQL's own programs on the path (`pg_config` finds them), on Mac or Linux, not as root:

```sh
npm ci
npx playwright install chromium
npm run team:check
```

This builds the web client, starts a throwaway database, and runs the server tests, a browser journey, a backup and restore, and the packaged release. The test server accepts made-up sign-ins, runs only on 127.0.0.1 and is not in the release.

## Set it up

1. **Package.** `npm run team:package` writes `dist/best-boy-team.tar.gz` and its SHA-256. Unpack it into a new folder on the server and run `npm ci --omit=dev --ignore-scripts`.
2. **Database.** Create an empty database, an owner login with CREATE on the database and on schema `public`, and a second login named `bestboy_app` with no other rights. Neither is a superuser. Take away CREATE on `public` from everyone else.
3. **Sign-in.** Register a web application with your provider, with the redirect address `https://<address>/api/callback`. It asks for `openid profile email` only. Limit who can sign in there: a single-tenant app in Entra, an internal app in Google Workspace. Anyone who can sign in can ask to join with a link, and the head of the team decides.
4. **Tables.** Run `node team/migrate.ts` with `MIGRATION_DATABASE_URL` for the owner login.
5. **Start.** Set `DATABASE_URL` for `bestboy_app` over verified TLS, `PUBLIC_ORIGIN` (https, no path), `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`. Run `npm run team:start` as one supervised process. It listens on 127.0.0.1:3000 unless `HOST` and `PORT` say otherwise.
6. **First administrator.** Sign in on the page. It shows your account ID. Run `node team/migrate.ts bootstrap` once with `MIGRATION_DATABASE_URL`, `OWNER_ID` set to that ID, and `OWNER_NAME`. Then remove all three from the machine.
7. **Behind a proxy.** Pass the original Host header and set `BEHIND_PROXY=1`, so sign-in limits count each person and not the proxy. The last address in `X-Forwarded-For` is trusted, so set it only when exactly one proxy stands in front and nothing else can reach the port.
8. **Check.** `/healthz` answers `{"ok":true}`, and `/api/me` answers 401 without a sign-in.

Common issuers: `https://accounts.google.com`, and `https://login.microsoftonline.com/<tenant ID>/v2.0`.

**Fresh sign-ins.** Managing people needs a sign-in from the last hour. The server reads that time from the provider's `auth_time`. Google leaves it out, so there the server counts from the moment Google answered. In Entra, add the optional ID-token claim `auth_time`.

**If you change the code,** the licence (AGPL-3.0) asks you to offer your version's source to the people who use your server. Put its address in `src/core/links.ts`: the page shows it under **Source code**.

## Run it

- **Sign-in** lasts 12 hours. Letting people in, changing roles, removing, suspending and making links need a sign-in from the last hour.
- **A connected computer** has its own key for 180 days. It can read, share, take back, note and edit, and cannot manage people. **Disconnect my computers** on the People page ends every key of that person at once.
- **Someone leaves:** the administrator suspends them with the `suspend` command, which has no button yet; each head can press Remove. Suspending ends sessions and computers at once.
- **A head leaves:** the administrator suspends them, sends a new head link and lets the new head in. The new head receives the shared cards that lost their owner.
- **Limits:** 400 sign-in requests a minute for each network address, 600 requests and 120 changes a minute for each person, 200 story entries a card, 256 KB a request. Done cards leave the board after 30 days and stay in the database.
- **Records:** `bestboy.audit` keeps who did what to which card and never the text. Keep links, cookies, codes and card text out of the proxy's logs too.
- **Upgrades:** run `node team/migrate.ts` with the owner login. After the first release, add a new file to `migrations` in `team/migrate.ts` and never edit an old one: the runner refuses a changed file.

## Back up and restore

Back up daily with `pg_dump` or the provider's own backup, encrypted, and decide how long copies live: a card taken back survives in them until then.

A restored copy would let removed people back in. So restore into a separate database with no network, then run

```sh
PGOPTIONS="-c bestboy.isolated_restore=<database>" psql -X -v ON_ERROR_STOP=1 -d <database> -f team/quarantine.sql
```

It ends every session, computer, link, membership and share, and keeps the cards and notes. Then run the bootstrap step again and let people back in one by one. Never run it on the live database. `npm run team:check` rehearses this each time.
